<template>
  <canvas ref="surface" class="sail-water" aria-hidden="true" />
</template>

<script setup lang="ts">
  import { ref, watchEffect } from 'vue';

  const props = defineProps<{ image: HTMLImageElement | null; running: boolean }>();
  const surface = ref<HTMLCanvasElement | null>(null);
  let elapsed = 0;

  function readTexture(canvas: HTMLCanvasElement, context: CanvasRenderingContext2D, image: HTMLImageElement) {
    const bounds = image.getBoundingClientRect();
    const position = getComputedStyle(image).objectPosition.split(' ');
    const anchorX = position[0] === 'center' ? 0.5 : parseFloat(position[0]) / 100;
    const anchorY = position[1] === 'center' ? 0.5 : parseFloat(position[1]) / 100;
    const scale = Math.max(bounds.width / image.naturalWidth, bounds.height / image.naturalHeight);
    const imageWidth = image.naturalWidth * scale;
    const imageHeight = image.naturalHeight * scale;
    const water = canvas.getBoundingClientRect();
    const scaleX = canvas.width / water.width;
    const scaleY = canvas.height / water.height;
    const left = (bounds.width - imageWidth) * anchorX;
    const top = (bounds.height - imageHeight) * anchorY - (water.top - bounds.top);
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, left * scaleX, top * scaleY, imageWidth * scaleX, imageHeight * scaleY);
    return context.getImageData(0, 0, canvas.width, canvas.height).data;
  }

  function separateWaterGrain(texture: Uint8ClampedArray, width: number, height: number) {
    const backdrop = new Float32Array(texture.length);
    const sums = new Float32Array(width + 1);
    const radius = Math.max(6, Math.round(width * 0.021));
    for (let y = 0; y < height; y += 1) {
      const start = y * width * 4;
      for (let channel = 0; channel < 3; channel += 1) {
        for (let x = 0; x < width; x += 1) {
          sums[x + 1] = sums[x] + texture[start + x * 4 + channel];
        }
        for (let x = 0; x < width; x += 1) {
          const left = Math.max(0, x - radius);
          const right = Math.min(width, x + radius + 1);
          backdrop[start + x * 4 + channel] = (sums[right] - sums[left]) / (right - left);
        }
      }
    }
    const grain = Float32Array.from(texture, (value, index) => value - backdrop[index]);
    return { backdrop, grain };
  }

  function createWaterFrame(
    context: CanvasRenderingContext2D,
    texture: Uint8ClampedArray,
    width: number,
    height: number,
  ) {
    const frame = context.createImageData(width, height);
    const pixels = frame.data;
    const { backdrop, grain } = separateWaterGrain(texture, width, height);

    let seed = 320137;
    const lightSamples = Array.from({ length: 17 }, () =>
      Float32Array.from({ length: 64 }, () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296 - 0.5;
      }),
    );
    function sampleLight(samples: Float32Array, coordinate: number) {
      const left = Math.floor(coordinate);
      const fraction = coordinate - left;
      const weight = fraction * fraction * (3 - 2 * fraction);
      return samples[left & 63] * (1 - weight) + samples[(left + 1) & 63] * weight;
    }

    const rows = Array.from({ length: height }, (_, y) => {
      const depth = y / (height - 1);
      const row = depth * 15.999;
      const start = Math.floor(row);
      return {
        speed: 3.4 + 12 * depth ** 1.55 + 1.3 * Math.sin(depth * 12),
        distance: width * (0.05 + 0.051 * depth),
        lightScale: 8 + depth * 13,
        patchWidth: 12 + depth * width * 0.075,
        drift: Float32Array.from({ length: width }, (_, x) => 0.86 + 0.21 * Math.sin((x / width) * 5.7 + depth * 2)),
        lightA: lightSamples[start],
        lightB: lightSamples[start + 1],
        lightBlend: row - start,
      };
    });

    // 两层纹理交替淡入淡出，水纹保持同向流动。
    return (time: number) => {
      for (let y = 0; y < height; y += 1) {
        const row = rows[y];
        const phaseA = ((time * row.speed) / row.distance + (y / height) * 0.22) % 1;
        const phaseB = (phaseA + 0.5) % 1;
        const mixA = Math.sin(Math.PI * phaseA) ** 2;
        const offsetA = (0.5 - phaseA) * row.distance;
        const offsetB = (0.5 - phaseB) * row.distance;
        const rowStart = y * width * 4;

        for (let x = 0; x < width; x += 1) {
          const localDrift = row.drift[x];
          const a = Math.max(0, Math.min(width - 1, x + offsetA * localDrift));
          const b = Math.max(0, Math.min(width - 1, x + offsetB * localDrift));
          const aLeft = Math.floor(a);
          const bLeft = Math.floor(b);
          const aIndex = rowStart + aLeft * 4;
          const bIndex = rowStart + bLeft * 4;
          const aRight = rowStart + Math.min(width - 1, aLeft + 1) * 4;
          const bRight = rowStart + Math.min(width - 1, bLeft + 1) * 4;
          const aFraction = a - aLeft;
          const bFraction = b - bLeft;
          const index = rowStart + x * 4;
          const coordinate = 11 + (x - row.speed * time * localDrift) / row.patchWidth;
          const aLight = sampleLight(row.lightA, coordinate);
          const bLight = sampleLight(row.lightB, coordinate);
          const light = aLight * (1 - row.lightBlend) + bLight * row.lightBlend;
          const luminance = (backdrop[index] + backdrop[index + 1]) / 2;
          const exposure = 1 + (light * row.lightScale) / 48;
          const reflected = light * row.lightScale * (0.3 + luminance / 100);

          for (let channel = 0; channel < 3; channel += 1) {
            const first = grain[aIndex + channel] * (1 - aFraction) + grain[aRight + channel] * aFraction;
            const second = grain[bIndex + channel] * (1 - bFraction) + grain[bRight + channel] * bFraction;
            const movingGrain = first * mixA + second * (1 - mixA);
            pixels[index + channel] = (backdrop[index + channel] + 1.7 * movingGrain) * exposure + reflected;
          }
          pixels[index + 3] = 255;
        }
      }
      context.putImageData(frame, 0, 0);
    };
  }

  watchEffect(
    (onCleanup) => {
      const canvas = surface.value;
      const image = props.image;
      if (!canvas || !image || !props.running) return;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) return;

      let previous: number | undefined;
      let lastPaint = -Infinity;
      let frameId = 0;
      let render: ReturnType<typeof createWaterFrame> | undefined;
      function syncSize() {
        if (!canvas || !image || !context) return;
        const bounds = canvas.getBoundingClientRect();
        const width = Math.round(bounds.width);
        const height = Math.round(bounds.height);
        render = undefined;
        if (width < 2 || height < 2) return;
        canvas.width = width;
        canvas.height = height;
        render = createWaterFrame(context, readTexture(canvas, context, image), width, height);
      }
      function paint(time: number) {
        if (previous !== undefined) elapsed += Math.min(0.05, (time - previous) / 1000);
        previous = time;
        if (time - lastPaint >= 31) {
          render?.(elapsed);
          lastPaint = time;
        }
        frameId = requestAnimationFrame(paint);
      }
      const resize = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(syncSize);
      resize?.observe(canvas);
      syncSize();
      frameId = requestAnimationFrame(paint);
      onCleanup(() => {
        cancelAnimationFrame(frameId);
        resize?.disconnect();
      });
    },
    { flush: 'post' },
  );
</script>

<style scoped>
  .sail-water {
    position: absolute;
    inset: auto 0 0;
    display: block;
    width: 100%;
    height: 16%;
    pointer-events: none;
    mask-image: linear-gradient(to bottom, transparent, #000 34%);
  }

  @media (prefers-reduced-motion: reduce) {
    .sail-water {
      display: none;
    }
  }
</style>
