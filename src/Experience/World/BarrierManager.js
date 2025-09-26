import * as THREE from "three"
import Experience from "../Experience.js"
import gameConfig from "../configs/gameConfig.js"

export default class BarrierManager {
    constructor(player) {
        this.experience = new Experience()
        this.scene = this.experience.scene
        this.player = player
        this.eventEmitter = this.experience.eventEmitter
        this.debug = this.experience.debug
        this.resources = this.experience.resources
        
        // config
        this.minHeight = gameConfig.barrier.minLength
        this.maxHeight = gameConfig.barrier.maxLength
        this.width = gameConfig.barrier.barrierWidth 
        this.yPositon = gameConfig.yPos
        this.laneWidth = gameConfig.laneWidth
        this.laneCount = gameConfig.laneCount
        this.gap = gameConfig.blockWallGenerator?.gap || 20

        // state
        this.barriers = []
        this.nextZ = gameConfig.barrier.nextZ

        this.occupancy = Array.from({ length: Math.max(0, this.laneCount - 1) }, () => [])

        // helper/tmp values
        this.halfLaneCount = Math.floor(this.laneCount / 2)
        this._idCounter = 1
        this.getTextures()
        this.createMaterial()
        this.spawnPattern(this.nextZ)
    }

    getTextures() {
        this.barrierTexture = this.resources.items.barrier
        this.barrierTexture.colorSpace = THREE.SRGBColorSpace
        this.barrierTexture.repeat.set(1, 3)
        this.barrierTexture.wrapS = THREE.RepeatWrapping
        this.barrierTexture.wrapT = THREE.RepeatWrapping
    }

    createMaterial() {
        this.barrierMaterial = new THREE.SpriteMaterial({
            map: this.barrierTexture,
            color: new THREE.Color('rgb(163, 236, 187)')
        })
    }

    playerLaneX(laneIndex) {
        return (laneIndex - this.halfLaneCount) * this.laneWidth
    }

    // barrier i sits between lane i and i+1 => midpoint
    barrierIndexToX(barrierIndex) {
        return this.playerLaneX(barrierIndex) + (this.laneWidth * 0.5)
    }

    getSpawnableIndices() {
        return Array.from({ length: Math.max(0, this.laneCount - 1) }, (_, i) => i)
    }

    // create barrier object and register in occupancy
    createBarrierSprite(barrierIndex, z) {
        const height = THREE.MathUtils.randFloat(this.minHeight, this.maxHeight)
        const material = this.barrierMaterial
        const sprite = new THREE.Sprite(material)
        sprite.scale.set(this.width, height, height)

        const x = this.barrierIndexToX(barrierIndex)
        sprite.position.set(x, this.yPositon, z)

        let helper = null
        if (this.debug?.active) {
            const box = new THREE.Box3().setFromCenterAndSize(sprite.position.clone(), sprite.scale.clone())
            helper = new THREE.Box3Helper(box, 0xff0000)
            this.scene.add(helper)
        }

        this.scene.add(sprite)

        // barrier record
        const id = this._idCounter++
        const barrierObj = {
            id,
            barrierIndex,
            sprite,
            height,
            helper
        }

        // add to array
        this.barriers.push(barrierObj)

        // register occupancy interval for this barrierIndex
        const half = height * 0.5
        const zMin = z - half
        const zMax = z + half
        this.occupancy[barrierIndex].push({ id, zMin, zMax, ref: barrierObj })

        if (this.debug?.active) {
            console.log(`Registered occupancy: barrierIndex=${barrierIndex} id=${id} z=[${zMin.toFixed(2)},${zMax.toFixed(2)}]`)
        }

        return barrierObj
    }

    spawnBarrierAtIndex(barrierIndex, z) {
        return this.createBarrierSprite(barrierIndex, z)
    }

    spawnPattern(z) {
        const spawnable = this.getSpawnableIndices()
        const filtered = spawnable.filter(i => i !== this.laneCount - 1)

        // === original barrier pattern (1 per lane, like before) ===
        const patternCounts = [3, 2, 1]
        const count = patternCounts[Math.floor(Math.random() * patternCounts.length)]
        const shuffled = filtered.slice().sort(() => 0.5 - Math.random())
        const selected = shuffled.slice(0, Math.min(count, shuffled.length))
        selected.forEach(i => this.spawnBarrierAtIndex(i, z))

        // === extra random barriers between lanes ===
        this.spawnRandomBarriers(z - this.gap * 0.5, z)

        // update nextZ
        this.nextZ = z - this.gap * 0.5
    }

    // Spawn extra random barriers between previous and current pattern
    spawnRandomBarriers(zStart, zEnd) {
        const buffer = 2; // distance from previous/next barriers to avoid overlap
        const minCount = 0;
        const maxCount = 5;

        // Random number of barriers
        const barrierCount = Math.floor(Math.random() * (maxCount - minCount + 1)) + minCount;

        // Pick unique lanes for this batch
        const laneIndices = Array.from({ length: this.laneCount - 1 }, (_, i) => i); // barrier indices
        for (let i = laneIndices.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [laneIndices[i], laneIndices[j]] = [laneIndices[j], laneIndices[i]];
        }

        const selectedLanes = laneIndices.slice(0, Math.min(barrierCount, laneIndices.length));

        // safe Z range
        const safeStart = zEnd + buffer;
        const safeEnd = zStart - buffer;
        const range = safeEnd - safeStart;

        selectedLanes.forEach((laneIndex, i) => {
            // evenly distribute barriers and add small random offset
            const z = safeStart + (range / selectedLanes.length) * i + Math.random() * 0.5;

            this.spawnBarrierAtIndex(laneIndex, z); // creates sprite + registers occupancy
        });
    }

    // remove barrier object and its occupancy interval
    _removeBarrierByIndex(arrIndex) {
        const barrier = this.barriers[arrIndex]
        if (!barrier) return
        // remove sprite & helper
        this.scene.remove(barrier.sprite)
        if (barrier.helper) this.scene.remove(barrier.helper)

        // remove occupancy entry by id
        const occ = this.occupancy[barrier.barrierIndex]
        const idx = occ.findIndex(item => item.id === barrier.id)
        if (idx !== -1) occ.splice(idx, 1)

        // remove from barriers array
        this.barriers.splice(arrIndex, 1)
    }

    /**
     * Occupancy based predictive check
     * originLane, targetLane are player lanes (0..laneCount-1)
     * moveDuration: how long sideways animation takes (seconds)
     * margin: extra slack in z (world units)
     */
    isMoveBlocked(originLane, targetLane, moveDuration = 0.2, margin = 0.05) {
        if (!this.player?.mesh) return false
        // barrier index that sits between origin and target
        const barrierIndex = Math.min(originLane, targetLane)

        if (barrierIndex < 0 || barrierIndex >= this.occupancy.length) return false

        // predicted Z after moveDuration (player moves forward during lateral tween)
        const playerSpeed = this.player.speed || 0
        const predictedZ = this.player.mesh.position.z - playerSpeed * moveDuration

        // player's z-range (predicted)
        const halfPlayerDepth = (this.player.mesh.scale.z || 1) * 0.5
        const playerZMin = predictedZ - halfPlayerDepth - margin
        const playerZMax = predictedZ + halfPlayerDepth + margin

        // check occupancy intervals for any overlap
        const occList = this.occupancy[barrierIndex]
        for (const interval of occList) {
            if (interval.zMax < playerZMin) continue
            if (interval.zMin > playerZMax) continue
            // overlap found -> blocked
            if (this.debug?.active) {
                console.log(`Move blocked by occupancy: barrierIndex=${barrierIndex} interval=[${interval.zMin.toFixed(2)},${interval.zMax.toFixed(2)}] playerZRange=[${playerZMin.toFixed(2)},${playerZMax.toFixed(2)}]`)
            }
            return true
        }
        return false
    }

    update() {
        if (!this.player?.mesh) return

        // remove old barriers when they pass behind player. Do housekeeping with occupancy
        for (let i = this.barriers.length - 1; i >= 0; i--) {
            const b = this.barriers[i]
            if (b.sprite.position.z > this.player.mesh.position.z + 5) {
                this._removeBarrierByIndex(i)
            }
        }

        // dynamic spawn
        if (this.player.mesh.position.z - this.nextZ < 30) {
            this.spawnPattern(this.nextZ)
        }
    }
}
