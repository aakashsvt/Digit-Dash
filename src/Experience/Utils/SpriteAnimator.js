import * as THREE from "three"

export default class SpriteAnimator {
    constructor({ texture, horizontalTiles, verticalTiles, frames, duration = 1000, sprite = null }) {
        // 🔒 clone texture to avoid affecting other materials
        this.texture = texture.clone()
        this.texture.needsUpdate = true

        this.hTiles = horizontalTiles
        this.vTiles = verticalTiles
        this.frames = frames
        this.duration = duration // ms for full cycle
        this.currentDisplayTime = 0
        this.currentFrame = 0
        this.sprite = sprite

        // Setup texture tiling (only one frame visible)
        this.texture.wrapS = this.texture.wrapT = THREE.RepeatWrapping
        this.texture.repeat.set(1 / this.hTiles, 1 / this.vTiles)

        // If a sprite was passed in, attach our cloned texture
        if (this.sprite && this.sprite.material && this.sprite.material.map) {
            this.sprite.material.map = this.texture

            // 🔧 auto-fix aspect ratio so it doesn’t look squashed
            const aspect = this.hTiles / this.vTiles
            this.sprite.scale.x *= aspect
        }
    }

    update(deltaMs) {
        if (!this.texture) return

        // Convert to seconds, clamp so bg tabs don't fast-forward too much
        const dt = Math.min(deltaMs / 1000, 0.05)
        this.currentDisplayTime += dt

        // Frame duration in seconds
        const frameDuration = (this.duration / this.frames) / 1000

        while (this.currentDisplayTime > frameDuration) {
            this.currentDisplayTime -= frameDuration
            this.currentFrame = (this.currentFrame + 1) % this.frames

            const column = this.currentFrame % this.hTiles
            const row = Math.floor(this.currentFrame / this.hTiles)

            this.texture.offset.x = column / this.hTiles
            this.texture.offset.y = 1 - (row + 1) / this.vTiles
        }
    }
}
