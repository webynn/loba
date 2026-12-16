import goods from './goods.webp'
import play from './play.webp'
export function Photo({ tile, image }: { tile: number | null; image: string | null }) {
  if (image || tile === null) return (
    <span aria-hidden="true" style={{ display:'block', width:'100%', aspectRatio:'1', overflow:'hidden' }}>
      {image && <img src={image} alt="" loading="lazy" style={{ width:'100%',height:'100%',objectFit:'cover' }} />}
    </span>
  )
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
        width="1254"
        height="1254"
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
