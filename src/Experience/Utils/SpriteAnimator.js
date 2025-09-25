import * as THREE from "three"

export default class SpriteAnimator {
    constructor(animationData) {
        this.animationData = animationData        
        this.texture = this.animationData.texture.clone()
        this.texture.needsUpdate = true
        
        this.frames = this.animationData.frameData    
                     
        this.duration = this.animationData.duration              // total cycle time in ms
        this.currentDisplayTime = 0
        this.currentFrame = 0
        this.sprite = this.animationData.sprite
        
        this.sheetWidth = this.animationData.sheetWidth          // full sheet width in px
        this.sheetHeight = this.animationData.sheetHeight        // full sheet height in px

        // configure texture
        this.texture.wrapS = this.texture.wrapT = THREE.RepeatWrapping

        // assign to sprite if given
        if (this.sprite && this.sprite.material && this.sprite.material.map) {
            this.sprite.material.map = this.texture
        }
        
        // initialize first frame
        if (this.frames?.length > 0) {
            this.applyFrame(this.frames[0])
        }
    }

    applyFrame(frame) {
        const sheetW = this.sheetWidth
        const sheetH = this.sheetHeight

        // normalize coordinates
        const u = frame.x / sheetW
        const vTop = frame.y / sheetH
        const w = frame.w / sheetW
        const h = frame.h / sheetH

        // Three.js UV origin is bottom-left, so flip vertically
        const v = 1 - vTop - h

        this.texture.offset.set(u, v)
        this.texture.repeat.set(w, h)
    }

    update(deltaMs) {
        if (!this.texture || !this.frames || this.frames.length === 0) return

        // clamp delta to avoid jumps when tab inactive
        const dt = Math.min(deltaMs, 50) / 1000
        this.currentDisplayTime += dt

        const frameDuration = (this.duration / this.frames.length) / 1000

        while (this.currentDisplayTime > frameDuration) {
            this.currentDisplayTime -= frameDuration
            this.currentFrame = (this.currentFrame + 1) % this.frames.length
            this.applyFrame(this.frames[this.currentFrame])
        }
    }
}
