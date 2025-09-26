import { Text } from 'troika-three-text'
import * as THREE from 'three'

let instance = null

export default class TextHandler {
    constructor(scene) {
        if (instance) return instance
        instance = this
        this.scene = scene
        this.textObjects = []
    }

    /**
     * Convert a rotation object in degrees to THREE.Euler in radians
     */
    _parseRotation(rotation = { x: 0, y: 0, z: 0 }) {
        return new THREE.Euler(
            THREE.MathUtils.degToRad(rotation.x || 0),
            THREE.MathUtils.degToRad(rotation.y || 0),
            THREE.MathUtils.degToRad(rotation.z || 0)
        )
    }

    /**
     * Convert position object {x,y,z} to THREE.Vector3
     */
    _parsePosition(position = { x: 0, y: 0, z: 0 }) {
        if (position instanceof THREE.Vector3) return position
        return new THREE.Vector3(position.x || 0, position.y || 0, position.z || 0)
    }

    /**
     * Create a new Troika Text with style presets
     * type = "positive" | "negative" | "default"
     */
    createText(options = {}) {
        const {
            text = 'Default Text',
            fontSize = 1,
            scaleFactor = 1,
            maxWidth = 10,
            position = { x: 0, y: 0, z: 0 },
            rotation = { x: 0, y: 0, z: 0 }, // degrees
            anchorX = 'center',
            anchorY = 'middle',
            font = '/fonts/luckiest-guy.ttf',
            type = 'default', // custom type
            resolution = 1024
        } = options

        const troikaText = new Text()
        troikaText.text = text
        troikaText.fontSize = fontSize * scaleFactor
        troikaText.maxWidth = maxWidth * scaleFactor
        troikaText.position.copy(this._parsePosition(position))
        troikaText.rotation.copy(this._parseRotation(rotation))
        troikaText.anchorX = anchorX
        troikaText.anchorY = anchorY
        troikaText.font = font
        troikaText.resolution = resolution

        // === Apply styles based on type ===
        if (type === 'positive') {
            troikaText.color = 'rgb(97, 248, 77)' 
            troikaText.outlineColor = '#1A3A5A' 
            troikaText.outlineWidth = 0.06
            troikaText.outlineBlur = 0.002

            // Drop shadow
            this._applyDropShadow(troikaText, {
                color: '#1A3A5A',
                opacity: 0.45,
                offset: { x: 0.02, y: -0.02, z: -0.01 }
            })
        }
        else if (type === 'negative') {
            troikaText.color = '#FF6B6B' // Warm Coral Red
            troikaText.outlineColor = '#1A3A5A'
            troikaText.outlineWidth = 0.06
            troikaText.outlineBlur = 0.002

            this._applyDropShadow(troikaText, {
                color: '#1A3A5A',
                opacity: 0.45,
                offset: { x: 0.02, y: -0.02, z: -0.01 }
            })
        }
        else {
            // Default fallback
            troikaText.color = '#ffffff'
            troikaText.outlineColor = '#000000'
            troikaText.outlineWidth = 0.03
        }

        this.scene.add(troikaText)
        troikaText.sync()

        this.textObjects.push(troikaText)
        return troikaText
    }

    /**
     * Fake shadow by duplicating text behind with darker color
     */
    _applyDropShadow(original, { color = '#000000', opacity = 0.5, offset = { x: 0, y: 0, z: 0 } }) {
        const shadow = new Text()
        shadow.text = original.text
        shadow.font = original.font
        shadow.fontSize = original.fontSize
        shadow.anchorX = original.anchorX
        shadow.anchorY = original.anchorY
        shadow.position.copy(original.position.clone().add(new THREE.Vector3(offset.x, offset.y, offset.z)))
        shadow.rotation.copy(original.rotation)
        shadow.color = color

        shadow.material.transparent = true
        shadow.material.opacity = opacity

        this.scene.add(shadow)
        shadow.sync()
    }

    /**
     * Update an existing Troika Text
     */
    updateText(troikaText, newText, options = {}) {
        if (!troikaText) return

        Object.assign(troikaText, options)
        troikaText.text = newText
        troikaText.rotation.copy(this._parseRotation(options.rotation || { x: 0, y: 0, z: 0 }))

        troikaText.sync()
    }
}
