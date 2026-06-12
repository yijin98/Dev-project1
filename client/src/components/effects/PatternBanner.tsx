import { useGameStore } from '../../store/gameStore';

/** Stamped center banner: 炸弹! 王炸!! 春天 ×2! 踹! etc. */
export function PatternBanner() {
  const banner = useGameStore((s) => s.banner);
  if (!banner) return null;
  return (
    <div key={banner.key} className={`banner banner-${banner.kind}`}>
      {banner.text}
    </div>
  );
}
