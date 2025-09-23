import * as THREE from "three"
import Experience from "../Experience.js"
import TextHandler from "../Utils/TextHandler.js"
import gameConfig from "../configs/gameConfig.js"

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
        this.yPos = gameConfig.yPos
        this.laneCount = gameConfig.laneCount
        this.laneWidth = gameConfig.laneWidth
        this.gap = gameConfig.blockWallGenerator.gap
        this.betweenWallGap = this.gap * 0.5
        this.initialCount = gameConfig.blockWallGenerator.initialCount
        this.specialBlockMin = gameConfig.blockWallGenerator.specialBlockMin
        this.specialBlockMax = gameConfig.blockWallGenerator.specialBlockMax
        this.specialMovePattern = [2, 3]
        this.specialMovePatternIndex = 0
        this.nextSpecialBlockAfter = this.specialMovePattern[this.specialMovePatternIndex]

        this.specialSpawn = false
        this.groups = []
        this.blocks = []
        this.lastSpawnZ = -10

        // Debug UI
        if (this.debug.active) {
            this.debugFolder = this.debug.ui.addFolder("Numbers Manager")
            this.debugFolder.add(this, "gap").min(5).max(100).step(1).name("Group Gap")
        }

        // Initial groups
        this.spawnInitial()
    }

    spawnInitial() {
        for (let i = 0; i < this.initialCount; i++) {
            this.spawnGroup()
            if (i === 0) {
                this.gap *= 0.5
            }
        }
    }

    randomInRange(min, max) {
        return Math.floor(Math.random() * (max - min + 1)) + min
    }

    generateWallValues(count = this.laneCount, positives = 3, negatives = 2) {
        const S = this.player.getCounterValue()
        const R = this.player.getTotalWallsPassed()
        const values = []

        for (let i = 0; i < positives; i++) {
            const pos = Math.round(5 + R + (S * 0.2) + this.randomInRange(-2, 2))
            values.push(pos)
        }

        for (let i = 0; i < negatives; i++) {
            const neg = -Math.round(5 + R + (S * 0.5) + this.randomInRange(-2, 2))
            values.push(neg)
        }

        return this.shuffleArray(values)
    }

    generateZoneValues(count = this.laneCount, positives = 2, negatives = 1) {
        const S = this.player.getCounterValue()
        const R = this.player.getTotalWallsPassed()
        const values = []

        for (let i = 0; i < positives; i++) {
            const pos = Math.round(3 + R + (S * 0.02) + this.randomInRange(-1, 1))
            values.push(pos)
        }

        for (let i = 0; i < negatives; i++) {
            const neg = -Math.round(3 + R + (S * 0.05) + this.randomInRange(-1, 1))
            values.push(neg)
        }

        return this.shuffleArray(values)
    }


    shuffleArray(array) {
        for (let i = array.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1))
                ;[array[i], array[j]] = [array[j], array[i]]
        }
        return array
    }


    createNumberSprite(value, x, y, z) {
        let isSpecial = false

        if (this.specialSpawn) {
            // for empty special block
            value = ''
            this.spriteColour = 0xffff00
            isSpecial = true
            this.specialSpawn = false
        } else {
            this.spriteColour = value >= 0 ? 0x00ff00 : 0xff0000
        }

        const spriteMat = new THREE.SpriteMaterial({
            color: this.spriteColour,
        })

        const sprite = new THREE.Sprite(spriteMat)
        sprite.scale.set(0.9, 0.9, 0.9)
        sprite.position.set(x, y, z)

        // Attach text
        const textMesh = this.textHandler.createText({
            text: value.toString(),
            fontSize: 0.5,
            color: 0xffffff,
            position: { x: 0, y: 1, z: 0 },
            rotation: { x: -90, y: 0, z: 0 },
        })
        sprite.add(textMesh)

        let helper = null
        if (this.debug.active) {
            const box = new THREE.Box3().setFromCenterAndSize(
                sprite.position.clone(),
                new THREE.Vector3(sprite.scale.x, sprite.scale.y, sprite.scale.z)
            )
            helper = new THREE.Box3Helper(box, 0x00ff00)
        }

        return { mesh: sprite, sprite, value, helper, isSpecial }
    }

    spawnGroup(zPos = null) {
        const y = this.yPos
        const half = Math.floor(this.laneCount / 2)
        const values = this.generateWallValues()

        if (zPos === null) {
            zPos = this.lastSpawnZ - this.gap
        }

        const group = new THREE.Group()
        const numbers = []

        for (let lane = 0; lane < this.laneCount; lane++) {
            const value = values[lane]
            const x = (lane - half) * this.laneWidth
            const num = this.createNumberSprite(value, x, y, zPos)

            group.add(num.mesh)
            if (num.helper) group.add(num.helper)

            numbers.push(num)
        }

        this.nextSpecialBlockAfter--

        if (this.nextSpecialBlockAfter <= 0) {
            this.specialSpawn = true

            // increment index and wrap correctly
            this.specialMovePatternIndex = (this.specialMovePatternIndex + 1) % this.specialMovePattern.length

            this.nextSpecialBlockAfter = this.specialMovePattern[this.specialMovePatternIndex]

            if (this.debug?.active) {
                console.log("Next special after:", this.nextSpecialBlockAfter)
            }
        }


        this.scene.add(group)
        this.groups.push({ group, numbers })
        this.lastSpawnZ = zPos
        this.spawnBetweenBlocks(zPos, zPos - this.betweenWallGap)
    }

    spawnBetweenBlocks(zStart, zEnd) {
        const y = 0.5
        const half = Math.floor(this.laneCount / 2)
        const buffer = 2 // 🔹 distance from each wall

        // Always 5 blocks: 3 positive, 2 negative
        const values = this.generateZoneValues(5, 3, 2)

        // 🔹 Pick unique lanes
        const laneIndices = Array.from({ length: this.laneCount }, (_, i) => i)
        for (let i = laneIndices.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1))
                ;[laneIndices[i], laneIndices[j]] = [laneIndices[j], laneIndices[i]]
        }

        // 🔹 Safe spawn area in Z
        const safeStart = zEnd + buffer
        const safeEnd = zStart - buffer
        const range = safeEnd - safeStart

        for (let i = 0; i < values.length; i++) {
            const lane = laneIndices[i % laneIndices.length] // unique for first N blocks
            const x = (lane - half) * this.laneWidth

            // evenly spread blocks across safe zone
            const z = safeStart + (range / values.length) * i + Math.random() * 0.5

            const block = this.createNumberSprite(values[i], x, y, z)
            this.scene.add(block.mesh)
            if (block.helper) this.scene.add(block.helper)

            this.blocks.push(block)
        }
    }

    handleCollision(grp, block, j) {
        if (grp.consumed) return
        grp.consumed = true

        this.eventEmitter.trigger("numberCollision", [
            {
                value: block.value,
                isSpecial: block.isSpecial,
            }
        ])

        this.eventEmitter.trigger("wallBlockCollision")

        // Cleanup
        grp.group.remove(block.mesh)
        if (block.helper) grp.group.remove(block.helper)
        grp.numbers.splice(j, 1)

        this.spawnGroup()
    }

    handleBlockCollision(block, idx) {
        this.eventEmitter.trigger("numberCollision", [
            {
                value: block.value,
                isSpecial: block.isSpecial,
            }
        ])

        // Cleanup
        this.scene.remove(block.mesh)
        if (block.helper) this.scene.remove(block.helper)
        this.blocks.splice(idx, 1)
    }

    update() {
        if (!this.player?.mesh) return

        const playerBB = new THREE.Box3().setFromCenterAndSize(
            this.player.mesh.position.clone(),
            new THREE.Vector3(
                this.player.mesh.scale.x,
                this.player.mesh.scale.y,
                this.player.mesh.scale.z
            )
        )

        // === Wall collisions ===
        for (let i = this.groups.length - 1; i >= 0; i--) {
            const grp = this.groups[i]
            if (grp.consumed) continue

            for (let j = grp.numbers.length - 1; j >= 0; j--) {
                const num = grp.numbers[j]
                const numBB = new THREE.Box3().setFromCenterAndSize(
                    num.sprite.position.clone(),
                    new THREE.Vector3(
                        num.sprite.scale.x,
                        num.sprite.scale.y,
                        num.sprite.scale.z
                    )
                )

                if (this.debug.active && num.helper) {
                    num.helper.box.copy(numBB)
                }

                if (playerBB.intersectsBox(numBB)) {
                    this.handleCollision(grp, num, j)
                }
            }

            if (grp.numbers.length === 0) {
                this.scene.remove(grp.group)
                this.groups.splice(i, 1)
            }
        }

        // === Between-block collisions ===
        for (let i = this.blocks.length - 1; i >= 0; i--) {
            const block = this.blocks[i]
            const blockBB = new THREE.Box3().setFromCenterAndSize(
                block.sprite.position.clone(),
                new THREE.Vector3(
                    block.sprite.scale.x,
                    block.sprite.scale.y,
                    block.sprite.scale.z
                )
            )

            if (this.debug.active && block.helper) {
                block.helper.box.copy(blockBB)
            }

            if (playerBB.intersectsBox(blockBB)) {
                this.handleBlockCollision(block, i)
            }
        }
    }
}
