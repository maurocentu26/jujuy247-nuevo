'use client';

import { useEffect, useRef } from 'react';
import { FLYER } from '../../../../lib/flyer/layout.mjs';

// Miniatura de una placa: `paint(ctx)` dibuja en coordenadas del flyer y acá se escala.
export default function FlyerThumb({ width = 88, paint }) {
  const ref = useRef(null);
  const height = Math.round((width * FLYER.height) / FLYER.width);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !paint) return undefined;
    const frame = requestAnimationFrame(() => {
      const ctx = canvas.getContext('2d');
      const scale = canvas.width / FLYER.width;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#2a2d30';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      paint(ctx);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    });
    return () => cancelAnimationFrame(frame);
  }, [paint, width]);

  return <canvas ref={ref} width={width * 2} height={height * 2} style={{ width, height }} aria-hidden="true" />;
}
