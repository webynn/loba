import type { ReactNode } from 'react'
import cup from '../practice/art/cup.webp'
import purse from './art/practice_purse.png'
import './rewards.css'

const icons = import.meta.glob('./art/art_*.png', { eager: true, import: 'default' }) as Record<
  string,
  string
>
export type BadgeName =
  'bolt' | 'book' | 'flame' | 'gem' | 'nav_profile' | 'target' | 'trophy' | 'word' | 'freeze'
export function Badge({ name, size = 36 }: { name: BadgeName; size?: number }) {
  return (
    <img aria-hidden="true" alt="" width={size} height={size} src={icons['./art/art_' + name + '.png']} />
  )
}
export function RewardScene({
  kind,
  title,
  children,
}: {
  kind: 'quests' | 'shop'
  title: ReactNode
  children: ReactNode
}) {
  return (
    <section className="app-scene" aria-live="polite">
      <div>
        <strong>{title}</strong>
        <p>{children}</p>
      </div>
      <img className="reward-art" alt="" src={kind === 'quests' ? cup : purse} />
    </section>
  )
}
