import * as THREE from "three"
import Experience from "../Experience.js"
import gameConfig from "../configs/gameConfig.js"

export default class Path {
    /**
     * @param {Object} player - player object with either .position.z or .mesh.position.z
     */
    constructor(player) {
        this.experience = new Experience()
        this.scene = this.experience.scene
        this.player = player
        this.resources = this.experience.resources
        const pathConfig = gameConfig.path;

        this.segmentLength = pathConfig.segmentLength;
        this.visibleSegments = Math.max(2, pathConfig.visibleSegments);
        this.laneCount = gameConfig.laneCount;
        this.laneWidth = gameConfig.laneWidth;
        this.recycleMargin = pathConfig.recycleMargin;
        this.overlap = pathConfig.overlap;
        this.debug = pathConfig.debug;
        this.useBasicMaterialForDebug = pathConfig.useBasicMaterialForDebug;

        this.segments = []
        this.startPlayerZ = this._getPlayerZ()

        this.getTextures()
        this.createMaterial()
        this.setLanes()
        this.setInitialGround()
    }

    getTextures() {
        this.seaTexture = this.resources.items.seaTexture
        this.seaTexture.colorSpace = THREE.SRGBColorSpace
        this.seaTexture.repeat.set(1, 35)
        this.seaTexture.wrapS = THREE.RepeatWrapping
        this.seaTexture.wrapT = THREE.RepeatWrapping
    }

    createMaterial() {
        this.material = new THREE.MeshStandardMaterial({
            map: this.seaTexture,
            alphaTest: 0.5
        })
    }
    setInitialGround() {
        for (let i = 0; i < this.visibleSegments; i++) {
            const z = -((this.visibleSegments - 1 - i) * this.segmentLength)
            this.spawnSegment(z)
        }
        this.updateSegmentRefs()
    }

    spawnSegment(zPos) {
        const geometry = new THREE.BoxGeometry(
            this.laneCount * this.laneWidth,
            0.2,
            this.segmentLength
        )
        geometry.translate(0, 0, -this.segmentLength / 2)

        const material = this.material
        const seg = new THREE.Mesh(geometry, material)
        seg.receiveShadow = true
        seg.position.z = zPos
        this.scene.add(seg)
        this.segments.push(seg)
    }

    updateSegmentRefs() {
        this.frontSegment = this.segments[0]
        this.middleIndex = Math.floor(this.segments.length / 2)
        this.middleSegment = this.segments[this.middleIndex]
        this.backSegment = this.segments[this.segments.length - 1]
    }

    moveSegment() {
        const seg = this.segments.pop()
        seg.position.z = this.frontSegment.position.z - this.segmentLength + this.overlap
        this.segments.unshift(seg)

        this.updateSegmentRefs()
    }

    setLanes() {
        this.lanePositions = []
        const isOdd = this.laneCount % 2 !== 0
        const half = Math.floor(this.laneCount / 2)

        for (let i = 0; i < this.laneCount; i++) {
            const offset = isOdd ? (i - half) : (i - half + 0.5)
            this.lanePositions.push(offset * this.laneWidth)
        }
    }

    update() {
        if (!this.player || !this.middleSegment) return

        const playerZ = this._getPlayerZ()
        const dir = (playerZ === this.startPlayerZ) ? -1 : Math.sign(playerZ - this.startPlayerZ)

        let shouldMove = false
        if (dir < 0) {
            shouldMove = playerZ < this.middleSegment.position.z - this.recycleMargin
        } else if (dir > 0) {
            shouldMove = playerZ > this.middleSegment.position.z + this.recycleMargin
        }

        if (shouldMove) {
            this.moveSegment()
            this.startPlayerZ = playerZ
        }
    }

    _getPlayerZ() {
        if (!this.player) return 0
        if (this.player.position?.z !== undefined) return this.player.position.z
        if (this.player.mesh?.position?.z !== undefined) return this.player.mesh.position.z
        return 0
    }
}
