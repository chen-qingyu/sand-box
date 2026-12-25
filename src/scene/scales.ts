/**
 * Scene-wide scale contract.
 *
 * The globe is drawn in earth radii (1 unit = 6371.0088 km). The launch
 * complex is its own local metre world (1 unit = 1 m) and the vehicle
 * inspection view reuses that metre convention without a geographic backdrop.
 * Never scale a vehicle up in the globe domain to make it readable.
 */

export const ROCKET_HEIGHT_M = 41.056
export const ROCKET_DIAMETER_M = 3.35

/**
 * The handover point from the local launch film to the orbital map. At T+10 s
 * the vehicle is roughly 112 m above the pad and already clear of the tower.
 */
export const LAUNCH_CUT_SEC = 10
