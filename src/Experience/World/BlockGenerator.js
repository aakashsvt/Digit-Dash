import * as THREE from "three"
import Experience from "../Experience.js"
import TextHandler from "../Utils/TextHandler.js"
import gameConfig from "../configs/gameConfig.js"
import SpriteAnimator from "../Utils/SpriteAnimator.js"
import { spriteAnimationConfig } from "../configs/spriteAnimationConfig.js"

export default class BlockGenerator {
    constructor(player) {
        this.experience = new Experience()
        this.scene = this.experience.scene
        this.time = this.experience.time
        this.player = player
        this.textHandler = new TextHandler(this.scene)
        this.resources = this.experience.resources
        this.eventEmitter = this.experience.eventEmitter
        this.debug = this.experience.debug

        // Config
        const cfg = gameConfig.blockWallGenerator
        this.yPos = gameConfig.yPos
        this.laneCount = gameConfig.laneCount
        this.laneWidth = gameConfig.laneWidth
        this.gap = cfg.gap
        this.betweenWallGap = this.gap * 0.5
        this.initialCount = cfg.initialCount
        this.specialMovePattern = cfg.specialMovePattern
        this.cleanupMargin = cfg.cleanupMargin

        // State
        this.animators = []
        this.specialMovePatternIndex = 0
        this.nextSpecialBlockAfter = this.specialMovePattern[0]
        this.specialSpawn = false
        this.groups = []
        this.blocks = []
        this.lastSpawnZ = -10

        // Player bounding box
        this.player.boundingBox = new THREE.Box3()

        // Debug UI
        if (this.debug.active) {
            this.debugFolder = this.debug.ui.addFolder("Numbers Manager")
            this.debugFolder.add(this, "gap").min(5).max(100).step(1).name("Group Gap")
        }
        this.getTextures()
        this.createMaterial()
        this.spawnInitial()
    }

    getTextures() {
        this.positiveBlockTexture = this.resources.items.positiveBlockSpritesheet
        this.negativeBlockTexture = this.resources.items.negativeBlockSpritesheet
        this.specialBlockTexture = this.resources.items.specialBlock

        this.positiveBlockTexture.colorSpace = THREE.SRGBColorSpace
        this.negativeBlockTexture.colorSpace = THREE.SRGBColorSpace
        this.specialBlockTexture.colorSpace = THREE.SRGBColorSpace
    }

    createMaterial() {
        this.positiveBlockSpriteMaterial = new THREE.SpriteMaterial({
            map: this.positiveBlockTexture,
        })

        this.negativeBlockSpriteMaterial = new THREE.SpriteMaterial({
            map: this.negativeBlockTexture,
            color: new THREE.Color('rgb(253, 179, 178)')
        })

        this.specialBlockSpriteMaterial = new THREE.SpriteMaterial({
            map: this.specialBlockTexture,
        })
    }

    randomInRange(min, max) {
        return Math.floor(Math.random() * (max - min + 1)) + min
    }

    shuffleArray(array) {
        for (let i = array.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1))
                ;[array[i], array[j]] = [array[j], array[i]]
        }
        return array
    }

    getShuffledLanes() {
        const lanes = Array.from({ length: this.laneCount }, (_, i) => i)
        return this.shuffleArray(lanes)
    }

    generateValues({ type = "wall", positives = 3, negatives = 2 } = {}) {
        // From-scratch generator tuned for:
        // - Hard cap 9999
        // - Start small, scale with player S and walls R
        // - Negatives grow faster & become punishing (chance to wipe)
        // - Adaptive ratio keeps total slots constant but shifts toward negatives over time
        // - All tuning knobs placed near top for easy adjustments

        // ---------- TUNING ----------
        const HARD_MAX = 9999;

        // Early-game positive ceiling (keeps first ~20-30 walls easy)
        const START_POS_MAX = 20;

        // How much positives scale with player value S (sublinear to avoid runaway)
        const POS_S_SCALE = 0.55;        // lower -> slower positive growth
        const POS_R_SCALE = 0.18;       // how walls passed R increases positive ceiling (slow)

        // How negatives scale (stronger than positives so they punish)
        const NEG_S_SCALE = 1.05;       // >1 so negatives can outpace S
        const NEG_R_SCALE = 0.9;        // R contributes significantly to negative growth

        // How quickly the run ramps difficulty (affects wipe chance & slot shifts)
        const RUN_RAMP_SPEED = 250;     // lower -> faster ramp

        // Bias shapes (gamma): <1 favors larger samples, >1 favors smaller
        const GAMMA_POS = 0.85;         // more medium/large positives later
        const GAMMA_NEG = 0.95;         // bias negatives toward larger values (punishing)

        // Wipe/punish chance baseline and scaling with R and S
        const WIPE_BASE = 0.01;         // small baseline chance early
        const WIPE_R_SCALE = 0.0009;    // grows per wall
        const WIPE_S_SCALE = 0.00008;   // grows with S (player size matters)

        // Ratio shift thresholds (in walls)
        const SHIFT_R1 = 60;            // begin shifting at ~60 walls
        const SHIFT_R2 = 180;           // stronger shift at ~180 walls

        // Minimum positive slots to keep some reward options
        const MIN_POS_SLOTS = 1;

        // ---------- READ STATE ----------
        const S = Math.max(0, Math.floor(this.player.getCounterValue()));
        const R = Math.max(0, Math.floor(this.player.getTotalWallsPassed()));
        const totalSlots = positives + negatives;
        const values = [];

        // ---------- DERIVED SCALES ----------
        const runFactor = Math.min(3, R / RUN_RAMP_SPEED); // 0..~3
        // Positive ceiling grows with S and R but remains sublinear and clamped
        let posMax = Math.floor(
            START_POS_MAX +
            Math.sqrt(S) * POS_S_SCALE * 8 +              // sqrt(S) to smooth early growth
            R * POS_R_SCALE
        );
        posMax = Math.max(3, Math.min(HARD_MAX, posMax));

        // Small pos floor that grows slightly over time to prevent only tiny positives later
        let posMin = Math.max(1, Math.floor(Math.min(Math.ceil(posMax * 0.03), 5 + Math.floor(R * 0.01))));

        // Negative ceiling grows faster with S and R (can exceed S to threaten wipe)
        let negMax = Math.floor(
            Math.max(2,
                S * NEG_S_SCALE * (1 + 0.18 * runFactor) +  // S-driven
                Math.pow(R, 0.9) * (NEG_R_SCALE * 0.6)      // R-driven (sublinear)
            )
        );
        // Ensure negatives are not tiny on long runs
        negMax = Math.max(negMax, 5 + Math.floor(R * 0.5));
        negMax = Math.max(1, Math.min(HARD_MAX, negMax));

        // Negative min grows so negatives remain meaningful
        let negMin = Math.max(1, Math.floor(Math.min(Math.ceil(negMax * 0.08), 4 + Math.floor(R * 0.02))));

        // ---------- SLOT BALANCING (KEEP TOTAL SLOTS CONSTANT) ----------
        // Base counts provided by caller
        let posCount = positives;
        let negCount = negatives;

        // Shift slots toward negatives with progress and if player S grows large
        let shift = 0;
        if (R >= SHIFT_R1) shift += 1;
        if (R >= SHIFT_R2) shift += 1;
        // also shift if player has large S relative to early thresholds
        if (S > 2000) shift += 1;
        // apply shift but keep total constant
        negCount = Math.min(totalSlots, negCount + shift);
        posCount = totalSlots - negCount;
        if (posCount < MIN_POS_SLOTS && totalSlots >= MIN_POS_SLOTS) {
            posCount = MIN_POS_SLOTS;
            negCount = totalSlots - posCount;
        }

        // ---------- SAMPLERS ----------
        const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.floor(v)));
        const biasedSampleRange = (min, max, gamma) => {
            min = clamp(min, 1, HARD_MAX);
            max = clamp(max, min, HARD_MAX);
            const span = max - min;
            const r = Math.random();
            // sample in [min, max] biased by gamma
            const val = Math.ceil(Math.pow(r, gamma) * span) + min;
            return clamp(val, min, max);
        };

        // Wipe/punish chance grows with R and S, clamp it
        const wipeChance = Math.min(
            0.75,
            WIPE_BASE + R * WIPE_R_SCALE + S * WIPE_S_SCALE
        );

        // Slight jitter amounts proportionate to magnitude
        const jitterFor = (v) => Math.max(1, Math.floor(Math.max(1, v) * 0.02));

        // ---------- GENERATE POSITIVES ----------
        for (let i = 0; i < posCount; i++) {
            // A small adaptive "powerup" slot can be inserted as 0 if desired (keeps total slots)
            // We'll keep powerups rare and more likely early or when S is low
            const powerupProb = 0.02 * (1 + Math.max(0, 1 - S / Math.max(1, posMax)));
            if (Math.random() < powerupProb) {
                values.push(0);
                continue;
            }

            // biased sampling yields many small values at start, larger later
            const jitter = Math.round(this.randomInRange(-jitterFor(posMax), jitterFor(posMax)));
            let v = biasedSampleRange(posMin, posMax, GAMMA_POS) + jitter;
            v = clamp(v, posMin, Math.min(posMax, HARD_MAX));
            values.push(v);
        }

        // ---------- GENERATE NEGATIVES ----------
        for (let i = 0; i < negCount; i++) {
            // occasionally create a heavy negative that can exceed player S to threaten game over
            if (Math.random() < wipeChance) {
                // wipe negative: choose a value in a range that can exceed S and approach negMax
                // lower bound is a substantial fraction of S or negMin
                const wipeLow = Math.max(1, Math.floor(Math.min(negMax, Math.max(negMin, S * 0.45))));
                const wipeHigh = Math.max(wipeLow, Math.floor(Math.min(HARD_MAX, Math.max(negMax, S * 1.25 + R * 0.6))));
                const bigNeg = biasedSampleRange(wipeLow, wipeHigh, 0.85); // bias to larger side
                values.push(-clamp(bigNeg, 1, HARD_MAX));
                continue;
            }

            // normal negative (punishing but not always wipe)
            const jitter = Math.round(this.randomInRange(-jitterFor(negMax), jitterFor(negMax)));
            let n = biasedSampleRange(negMin, negMax, GAMMA_NEG) + jitter;
            n = clamp(n, negMin, Math.min(negMax, HARD_MAX));
            values.push(-n);
        }

        // ---------- SAFETY: EXACT SLOT COUNT ----------
        while (values.length > totalSlots) values.splice(Math.floor(Math.random() * values.length), 1);
        while (values.length < totalSlots) values.push(Math.max(1, Math.floor(posMax / 2)));

        // ---------- SHUFFLE & RETURN ----------
        return this.shuffleArray(values);
    }

    createPositiveBlock(value, x, y, z) {
        const cfg = spriteAnimationConfig.positiveBlock

        // clone texture for independent UVs
        const tex = this.positiveBlockTexture.clone()
        tex.needsUpdate = true

        const mat = new THREE.SpriteMaterial({ map: tex })
        const sprite = new THREE.Sprite(mat)
        sprite.scale.set(0.9, 0.9, 0.9)
        sprite.position.set(x, y, z)

        const animationData = {
            texture: tex,
            frameData: cfg.frames,
            duration: cfg.duration,
            sheetWidth: cfg.sheetWidth,
            sheetHeight: cfg.sheetHeight,
            sprite
        }

        const animator = new SpriteAnimator(animationData)
        sprite.userData.animator = animator
        this.animators.push(animator)

        return { sprite, animator, isSpecial: false }
    }

    createNegativeBlock(value, x, y, z) {
        const cfg = spriteAnimationConfig.negativeBlock

        // clone texture for independent UVs
        const tex = this.negativeBlockTexture.clone()
        tex.needsUpdate = true

        const mat = new THREE.SpriteMaterial({ map: tex })
        const sprite = new THREE.Sprite(mat)
        sprite.scale.set(0.9, 0.9, 0.9)
        sprite.position.set(x, y, z)

        const animationData = {
            texture: tex,
            frameData: cfg.frames,
            duration: cfg.duration,
            sheetWidth: cfg.sheetWidth,
            sheetHeight: cfg.sheetHeight,
            sprite
        }

        const animator = new SpriteAnimator(animationData)
        sprite.userData.animator = animator
        this.animators.push(animator)

        return { sprite, animator, isSpecial: false }
    }

    createSpecialBlock(x, y, z) {
        const mat = this.specialBlockSpriteMaterial.clone() // or a dedicated texture if you have one
        const sprite = new THREE.Sprite(mat)
        sprite.scale.set(0.9, 0.9, 0.9)
        sprite.position.set(x, y, z)
        return { sprite, animator: null, isSpecial: true }
    }

    createNumberBlock(value, x, y, z) {
        let sprite, animator, isSpecial = false

        if (this.specialSpawn) {
            // force special
            ({ sprite, animator, isSpecial } = this.createSpecialBlock(x, y, z))
            value = ""
            this.specialSpawn = false
        } else if (value >= 0) {
            ({ sprite, animator, isSpecial } = this.createPositiveBlock(value, x, y, z))
        } else {
            ({ sprite, animator, isSpecial } = this.createNegativeBlock(value, x, y, z))
        }

        // Attach text (skip for special)
        if (value !== "") {
            const textMesh = this.textHandler.createText({
                text: value.toString(),
                fontSize: 0.4,
                color: 0xffffff,
                position: { x: 0, y: 1, z: 0 },
                rotation: { x: -90, y: 0, z: 0 },
            })
            sprite.add(textMesh)
        }

        // Bounding box
        const boundingBox = new THREE.Box3().setFromCenterAndSize(
            sprite.position.clone(),
            sprite.scale.clone()
        )
        const helper = this.debug.active ? new THREE.Box3Helper(boundingBox, 0x00ff00) : null

        return { mesh: sprite, sprite, value, helper, isSpecial, boundingBox, animator }
    }

    disposeSprite(sprite) {
        if (!sprite) return;

        if (sprite.material) {
            if (sprite.material.map) sprite.material.map.dispose();
            sprite.material.dispose();
        }
        // Remove from parent if not already
        if (sprite.parent) sprite.parent.remove(sprite);
    }

    updateSpecialSpawn() {
        this.nextSpecialBlockAfter--
        if (this.nextSpecialBlockAfter <= 0) {
            this.specialSpawn = true
            this.specialMovePatternIndex =
                (this.specialMovePatternIndex + 1) % this.specialMovePattern.length
            this.nextSpecialBlockAfter = this.specialMovePattern[this.specialMovePatternIndex]
            if (this.debug?.active) console.log("Next special after:", this.nextSpecialBlockAfter)
        }
    }

    spawnInitial() {
        for (let i = 0; i < this.initialCount; i++) {
            this.spawnGroup()
            if (i === 0) this.gap *= 0.5
        }
    }

    spawnGroup(zPos = null) {
        const y = this.yPos
        const half = Math.floor(this.laneCount / 2)
        const values = this.generateValues({ type: "wall" })

        zPos = zPos ?? this.lastSpawnZ - this.gap
        const group = new THREE.Group()
        const numbers = []

        values.forEach((value, lane) => {
            const x = (lane - half) * this.laneWidth
            const num = this.createNumberBlock(value, x, y, zPos)
            group.add(num.mesh)
            if (num.helper) group.add(num.helper)
            numbers.push(num)
        })

        this.updateSpecialSpawn()
        this.scene.add(group)
        this.groups.push({ group, numbers })
        this.lastSpawnZ = zPos

        this.spawnBetweenBlocks(zPos, zPos - this.betweenWallGap)
    }

    spawnBetweenBlocks(zStart, zEnd) {
        const y = 0.5
        const half = Math.floor(this.laneCount / 2)
        const buffer = 2
        const values = this.generateValues({ type: "zone", positives: 3, negatives: 2 })
        const laneIndices = this.getShuffledLanes()

        const safeStart = zEnd + buffer
        const safeEnd = zStart - buffer
        const range = safeEnd - safeStart

        values.forEach((val, i) => {
            const lane = laneIndices[i % laneIndices.length]
            const x = (lane - half) * this.laneWidth
            const z = safeStart + (range / values.length) * i + Math.random() * 0.5

            const block = this.createNumberBlock(val, x, y, z)
            this.scene.add(block.mesh)
            if (block.helper) this.scene.add(block.helper)
            this.blocks.push(block)
        })
    }

    handleCollision(grp, block, j) {
        if (grp.consumed) return
        grp.consumed = true

        this.eventEmitter.trigger("numberCollision", [{ value: block.value, isSpecial: block.isSpecial }])
        this.eventEmitter.trigger("wallBlockCollision")

        grp.group.remove(block.mesh)
        if (block.helper) grp.group.remove(block.helper)
        grp.numbers.splice(j, 1)

        this.spawnGroup()
    }

    handleBlockCollision(block, idx) {
        this.eventEmitter.trigger("numberCollision", [{ value: block.value, isSpecial: block.isSpecial }])
        this.scene.remove(block.mesh)
        if (block.helper) this.scene.remove(block.helper)
        this.blocks.splice(idx, 1)
    }

    update() {
        if (!this.player?.mesh) return

        // Update player bounding box
        this.player.boundingBox.setFromCenterAndSize(
            this.player.mesh.position,
            this.player.mesh.scale
        )

        // Update animators
        for (let i = this.animators.length - 1; i >= 0; i--) {
            const a = this.animators[i]
            if (!a.sprite || !a.sprite.parent) {
                this.animators.splice(i, 1)
                continue
            }
            a.update(this.time.delta)
        }

        // Wall collisions
        for (let i = this.groups.length - 1; i >= 0; i--) {
            const grp = this.groups[i]
            if (grp.consumed) continue

            for (let j = grp.numbers.length - 1; j >= 0; j--) {
                const num = grp.numbers[j]
                num.boundingBox.setFromCenterAndSize(num.sprite.position, num.sprite.scale)

                if (this.player.boundingBox.intersectsBox(num.boundingBox)) {
                    this.handleCollision(grp, num, j)
                }
            }

            // Remove empty groups
            if (grp.numbers.length === 0) {
                grp.numbers.forEach(num => {
                    if (num.animator) {
                        const index = this.animators.indexOf(num.animator)
                        if (index >= 0) this.animators.splice(index, 1)
                    }
                    this.disposeSprite(num.sprite)
                    if (num.helper) this.scene.remove(num.helper)
                })
                this.scene.remove(grp.group)
                this.groups.splice(i, 1)
            }
        }

        // Between-block collisions
        for (let i = this.blocks.length - 1; i >= 0; i--) {
            const block = this.blocks[i]
            block.boundingBox.setFromCenterAndSize(block.sprite.position, block.sprite.scale)

            if (this.player.boundingBox.intersectsBox(block.boundingBox)) {
                this.handleBlockCollision(block, i)
            }
        }

        // Cleanup old wall groups
        for (let i = this.groups.length - 1; i >= 0; i--) {
            const grp = this.groups[i]
            if (grp.numbers.length > 0) {
                const firstBlock = grp.numbers[0].sprite
                if (firstBlock.position.z > this.player.mesh.position.z + this.cleanupMargin) {
                    grp.numbers.forEach(num => {
                        if (num.animator) {
                            const index = this.animators.indexOf(num.animator)
                            if (index >= 0) this.animators.splice(index, 1)
                        }
                        this.disposeSprite(num.sprite)
                        if (num.helper) this.scene.remove(num.helper)
                    })
                    this.scene.remove(grp.group)
                    this.groups.splice(i, 1)
                }
            }
        }

        // Cleanup old between-blocks
        for (let i = this.blocks.length - 1; i >= 0; i--) {
            const block = this.blocks[i]
            if (block.sprite.position.z > this.player.mesh.position.z + this.cleanupMargin) {
                if (block.animator) {
                    const index = this.animators.indexOf(block.animator)
                    if (index >= 0) this.animators.splice(index, 1)
                }
                this.disposeSprite(block.sprite)
                if (block.helper) this.scene.remove(block.helper)
                this.blocks.splice(i, 1)
            }
        }
    }
}
