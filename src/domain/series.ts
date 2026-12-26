import type { MissionModel } from './model'
import type { ChannelKey } from './types'

/** Pure presentation helper over an already-loaded server model. */
export function channelSeries(model: MissionModel, key: ChannelKey): Array<{ t: number; value: number | null }> {
  return model.trajectory.map((sample) => {
    switch (key) {
      case 'alt':
        return { t: sample.t, value: sample.t >= 0 ? sample.altKm : null }
      case 'speed':
        return { t: sample.t, value: sample.t >= 0 ? sample.speedKmS : null }
      case 'downrange':
        return { t: sample.t, value: sample.t >= 0 ? sample.downrangeKm : null }
      case 'vz':
        return { t: sample.t, value: sample.t >= 0 ? sample.verticalSpeedKmS : null }
      case 'fpa':
        return { t: sample.t, value: sample.t >= 0 ? sample.fpaDeg : null }
      case 'gLoad':
        return { t: sample.t, value: sample.t >= 0 ? sample.gLoad : null }
      case 'q':
        return { t: sample.t, value: sample.t >= 0 ? sample.qPa / 1000 : null }
      case 'mass':
        return { t: sample.t, value: sample.t >= 0 ? sample.massKg : null }
    }
  })
}
