import Experience from "../Experience.js"

export default class InputHandler {
    constructor() {
        this.experience = new Experience()
        this.eventEmitter = this.experience.eventEmitter

        // drag vars
        this.dragging = false
        this.startX = 0
        this.currentX = 0
        this.threshold = 70 

        this.init()
    }

    init() { 
        // Keyboard events
        window.addEventListener("keydown", (e) => {
            switch (e.code) {
                case "ArrowLeft":
                    this.eventEmitter.trigger("left")
                    break
                case "ArrowRight":
                    this.eventEmitter.trigger("right")
                    break
            }
        })

        // Mouse events
        window.addEventListener("mousedown", (e) => {
            this.dragging = true
            this.startX = e.clientX
        })
        window.addEventListener("mousemove", (e) => {
            if (!this.dragging) return
            this.currentX = e.clientX
            this.checkDrag()
        })
        window.addEventListener("mouseup", () => {
            this.dragging = false
        })

        // Touch events
        window.addEventListener("touchstart", (e) => {
            this.dragging = true
            this.startX = e.touches[0].clientX
        })
        window.addEventListener("touchmove", (e) => {
            if (!this.dragging) return
            this.currentX = e.touches[0].clientX
            this.checkDrag()
        })
        window.addEventListener("touchend", () => {
            this.dragging = false
        })
    }

    checkDrag() {
        const diffX = this.currentX - this.startX
        if (Math.abs(diffX) > this.threshold) {
            if (diffX > 0) {
                this.eventEmitter.trigger("right")
            } else {
                this.eventEmitter.trigger("left")
            }
            // reset startX so movement triggers only once per drag segment
            this.startX = this.currentX
        }
    }
}
