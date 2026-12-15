import goods from './goods.jpg'
import play from './play.jpg'
export function Photo({ tile }: { tile: number }) {
  return (
    <span
      aria-hidden="true"
      style={{
        display: 'block',
        width: '100%',
        aspectRatio: '1',
        overflow: 'hidden',
        position: 'relative',
      }}
    >
      <img
        src={tile < 4 ? goods : play}
        alt=""
        style={{
          position: 'absolute',
          width: '201%',
          height: '201%',
          maxWidth: 'none',
          left: tile % 2 ? '-100.75%' : '-.25%',
          top: tile % 4 >= 2 ? '-100.75%' : '-.25%',
        }}
      />
    </span>
  )
}
