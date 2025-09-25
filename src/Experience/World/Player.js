import * as THREE from 'three'
import gsap from 'gsap'
import Experience from '../Experience.js'
import TextHandler from '../Utils/TextHandler.js'
import gameConfig from '../configs/gameConfig.js'

export default class Player {
    constructor() {
        this.experience = new Experience()
        this.camera = this.experience.camera
        this.scene = this.experience.scene
        this.eventEmitter = this.experience.eventEmitter
        this.textHandler = new TextHandler(this.scene)
        this.time = this.experience.time
        this.resources = this.experience.resources
        this.playerTexture = this.resources.items.bird
        this.resources = this.experience.resources
        this.turtleSprite = this.resources.items.turtle
        this.turtleSprite.colorSpace = THREE.SRGBColorSpace
        // Config
        this.laneIndex = gameConfig.player.laneIndex
        this.laneCount = gameConfig.laneCount
        this.laneWidth = gameConfig.laneWidth
        this.speed = gameConfig.player.speed
        this.maxSpeed = gameConfig.player.maxSpeed
        this.acceleration = gameConfig.player.acceleration
        this.yPosition = gameConfig.yPos
        this.specialMoveTime = gameConfig.player.specialMoveTime

        // State
        this.isDead = false
        this.isMoving = false
        this.isControlsBlocked = false
        this.counterValue = gameConfig.player.counterValue
        this.hasSpecialMove = false
        this.specialMoveEndTime = 0
        this.tmpBox = new THREE.Box3()
        this.tmpVec3 = new THREE.Vector3()

        this.onLeft = this.moveLeft.bind(this)
        this.onRight = this.moveRight.bind(this)
        this.onNumberCollision = this.updatePlayerCounterText.bind(this)
        this.onGameOver = this.gameOver.bind(this)

        this.totalWallsPassed = 0

        this.createPlayer()
        this.registerEvents()
        this.createPlayerCounterText()
    }

    setBarrierManager(barrierManager) {
        this.barrierManager = barrierManager
    }

    laneIndexToX(laneIndex) {
        const half = Math.floor(this.laneCount / 2)
        return (laneIndex - half) * this.laneWidth
    }

    createPlayer() {
        this.material = new THREE.SpriteMaterial({ map: this.turtleSprite, alphaTest: 0 })
        this.mesh = new THREE.Sprite(this.material)
        this.mesh.scale.set(1, 1, 1)
        this.mesh.position.x = this.laneIndexToX(this.laneIndex)
        this.mesh.position.y = this.yPosition
        this.mesh.position.z = gameConfig.player.startZPos

        this.scene.add(this.mesh)

        if (this.experience.debug?.active) {
            const box = new THREE.Box3().setFromCenterAndSize(
                this.mesh.position,
                new THREE.Vector3(this.mesh.scale.x, this.mesh.scale.y, this.mesh.scale.z)
            )
            this.helper = new THREE.Box3Helper(box, 0x00ff00)
            this.scene.add(this.helper)
        }
    }

    registerEvents() {
        this.eventEmitter.on('left', this.onLeft)
        this.eventEmitter.on('right', this.onRight)
        this.eventEmitter.on('numberCollision', this.onNumberCollision)
        this.eventEmitter.on('wallBlockCollision', () => {
            this.blockControls()
            this.updateWallsPassed()
        })
        this.eventEmitter.on('gameOver', this.onGameOver)
    }

    updateWallsPassed() {
        this.totalWallsPassed++
    }

    getTotalWallsPassed() {
        return this.totalWallsPassed
    }

    getCounterValue() {
        return this.counterValue
    }

    blockControls() {
        this.startZ = 0
        this.isControlsBlocked = true
    }

    createPlayerCounterText() {
        this.counterText = this.textHandler.createText({
            text: this.counterValue.toString(),
            fontSize: 0.3,
            color: 0xffffff,
            position: {
                x: this.mesh.position.x,
                y: this.mesh.position.y + 1,
                z: this.mesh.position.z
            },
            rotation: { x: -90, y: 0, z: 0 },
            outlineWidth: 0.01
        })
        this.scene.add(this.counterText)
        // this.counterText.visible = false
    }

    updatePlayerCounterText(eventData) {
        const number = eventData.value
        const specialBlock = eventData.isSpecial
        if (specialBlock) {
            this.activateSpecialMove()
        }
        if (this.hasSpecialMove && number < 0) {
            return
        }

        // on special move the data in number sent is empty string so we don't add string and early return
        if (specialBlock) return
        this.counterValue += number
        if (this.counterText) {
            this.counterText.text = this.counterValue.toString()
            this.counterText.sync()
        }

        if (this.counterValue <= 0) {
            this.eventEmitter.trigger('gameOver')
            return
        } else {
            this.eventEmitter.trigger('scoreUpdated')
        }
    }

    moveLeft() {
        if (this.isDead || this.isMoving || this.isControlsBlocked) return
        if (this.laneIndex <= 0) return

        const targetLane = this.laneIndex - 1
        const moveDuration = 0.2

        let blocked = false
        if (this.barrierManager) {
            if (typeof this.barrierManager.isMoveBlocked === 'function') {
                blocked = this.barrierManager.isMoveBlocked(this.laneIndex, targetLane, moveDuration)
            }
        }

        if (blocked) return

        this.isMoving = true
        this.laneIndex = targetLane
        this.updatePosition(moveDuration, () => { this.isMoving = false })
    }

    moveRight() {
        if (this.isDead || this.isMoving || this.isControlsBlocked) return
        if (this.laneIndex >= this.laneCount - 1) return

        const targetLane = this.laneIndex + 1
        const moveDuration = 0.2

        let blocked = false
        if (this.barrierManager) {
            if (typeof this.barrierManager.isMoveBlocked === 'function') {
                blocked = this.barrierManager.isMoveBlocked(this.laneIndex, targetLane, moveDuration)
            } else if (typeof this.barrierManager.isLaneBlocked === 'function') {
                const predictedZ = this.mesh.position.z - (this.speed || 0) * moveDuration
                blocked = this.barrierManager.isLaneBlocked(targetLane, predictedZ)
            }
        }

        if (blocked) return

        this.isMoving = true
        this.laneIndex = targetLane
        this.updatePosition(moveDuration, () => { this.isMoving = false })
    }

    updatePosition(duration = 0.2, onComplete = null) {
        const targetX = this.laneIndexToX(this.laneIndex)

        gsap.to(this.mesh.position, {
            x: targetX,
            duration,
            ease: 'power2.out',
            onComplete: () => {
                if (typeof onComplete === 'function') onComplete()
            }
        })
    }

    activateSpecialMove() {
        this.hasSpecialMove = true
        this.currentTime = 0

        if (this.experience.debug?.active) {
            console.log('Special move activated for', this.specialMoveTime, 'seconds')
        }
    }

    gameOver() {
        if (this.isDead) return
        this.isDead = true

        this.eventEmitter.off('left', this.onLeft)
        this.eventEmitter.off('right', this.onRight)
        this.eventEmitter.off('numberCollision', this.onNumberCollision)
        this.eventEmitter.off('gameOver', this.onGameOver)

        try { gsap.killTweensOf(this.mesh.position) } catch (e) { }

        // if (this.material) {
        //     if (this.material.map) { this.material.map.dispose(); this.material.map = null }
        //     if (typeof this.material.dispose === 'function') this.material.dispose()
        //     this.material = null
        // }

        try {
            if (this.helper) this.scene.remove(this.helper)
        } catch (e) { }
    }

    update() {
        if (this.isDead) return

        // special move timer
        if (this.hasSpecialMove) {
            this.currentTime += this.time.delta
            if (this.currentTime >= this.specialMoveTime) {
                this.hasSpecialMove = false
            }
        }

        // controls block 
        if (this.isControlsBlocked) {
            this.startZ -= this.speed * this.time.delta * 0.001
            if (this.startZ <= -(this.mesh.scale.z * 2)) {
                this.isControlsBlocked = false
            }
        }
        
        // player speed
        // accelerate using delta
        if (this.speed < this.maxSpeed) {
            this.speed += this.acceleration * this.time.delta * 0.001
            if (this.speed > this.maxSpeed) this.speed = this.maxSpeed
        }

        // move player using delta
        this.mesh.position.z -= this.speed * this.time.delta * 0.001

        // camera follow
        if (this.camera && typeof this.camera.followPlayer === 'function') {
            this.camera.followPlayer(this.mesh.position)
        }

        // player counter text position update
        if (this.counterText) {
            this.counterText.position.set(
                this.mesh.position.x,
                this.mesh.position.y + 0.5,
                this.mesh.position.z
            )
        }

        // debug to view bounding box
        if (this.helper) {
            this.tmpBox.setFromCenterAndSize(
                this.mesh.position,
                new THREE.Vector3(this.mesh.scale.x, this.mesh.scale.y, this.mesh.scale.z)
            )
            this.helper.box.copy(this.tmpBox)
        }
    }
}
