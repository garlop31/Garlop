import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { Maneuver } from '../services/here/types';
import type { IconName } from './RoundButton';

/** Flèche correspondant à une manœuvre HERE. */
export function maneuverIconName(m: Pick<Maneuver, 'action' | 'direction' | 'severity'> | undefined): IconName {
  if (!m) return 'arrow-up';
  const left = m.direction === 'left';
  const right = m.direction === 'right';
  switch (m.action) {
    case 'arrive':
      return 'flag-checkered';
    case 'depart':
      return 'navigation-variant';
    case 'uTurn':
      return left ? 'arrow-u-left-top' : 'arrow-u-right-top';
    case 'roundaboutEnter':
    case 'roundaboutPass':
    case 'roundaboutExit':
      return left ? 'rotate-left' : 'rotate-right';
    case 'turn':
      if (m.severity === 'light') return left ? 'arrow-top-left' : right ? 'arrow-top-right' : 'arrow-up';
      return left ? 'arrow-left-top' : right ? 'arrow-right-top' : 'arrow-up';
    case 'keep':
    case 'exit':
    case 'ramp':
      return left ? 'arrow-top-left' : right ? 'arrow-top-right' : 'arrow-up';
    default:
      return 'arrow-up';
  }
}

export function ManeuverIcon({ maneuver, size, color }: { maneuver?: Maneuver; size: number; color: string }) {
  return <MaterialCommunityIcons name={maneuverIconName(maneuver)} size={size} color={color} />;
}
