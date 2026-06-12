import { useEffect, useRef } from 'react';
import { registerParticleCanvas } from '../../effects/particles';

/** Full-screen overlay canvas all particle effects draw onto. */
export function ParticleCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    return registerParticleCanvas(ref.current);
  }, []);
  return <canvas ref={ref} className="particle-canvas" />;
}
