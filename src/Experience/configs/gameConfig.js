export default {

    laneCount: 5,
    laneWidth: 1.2,
    yPos: 0.5,

    player: {
        laneIndex: 2,
        speed: 2,
        maxSpeed: 3.6,
        acceleration: 0.02,
        counterValue: 0,
        specialMoveTime: 5000,
        startZPos: -20
    },

    path: {
        segmentLength: 200,
        visibleSegments: 3,
        recycleMargin: 10,
        overlap: 0.05,
        debug: false,
        useBasicMaterialForDebug: true
    },

    blockWallGenerator: {
        gap: 26,
        initialCount: 1,
        specialBlockMin: 2,
        specialBlockMax: 3,
        specialMovePattern: [2,3],
        cleanupMargin:  3
    },

    barrier: {
        minLength: 2,
        maxLength: 4,
        nextZ: -36,
        barrierWidth: 0.2,
    },
}
