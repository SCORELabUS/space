import { useEffect, useRef, useState } from 'react';
import { FiUpload, FiRefreshCw } from 'react-icons/fi';
import DirectoryDialog from './DirectoryDialog';

const initial = { zoom: 1, x: 0, y: 0 };
const size = 128;

function encodePixels(pixels: Uint8ClampedArray) {
  let raw = '';
  for (let i = 0; i < pixels.length; i += 4096)
    raw += String.fromCharCode(...pixels.subarray(i, i + 4096));
  return btoa(raw);
}

async function decode(file: File) {
  if (file.size > 5 * 1024 * 1024) throw new Error('Choose an image of 5 MB or less.');
  const signature = Array.from(new Uint8Array(await file.slice(0, 12).arrayBuffer()), b =>
    b.toString(16).padStart(2, '0')
  ).join('');
  if (!/^(89504e470d0a1a0a|ffd8ff|52494646.{8}57454250)/.test(signature))
    throw new Error('Choose a PNG, JPEG or WebP image.');
  const image = new Image();
  const url = URL.createObjectURL(file);
  try {
    image.src = url;
    await image.decode();
    if (image.naturalWidth * image.naturalHeight > 25000000)
      throw new Error('Choose a smaller image, up to 25 megapixels.');
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export default function LogoEditor({
  name,
  hasLogo,
  busy,
  save,
}: {
  name: string;
  hasLogo: boolean;
  busy: boolean;
  save: (pixels: string) => Promise<boolean>;
}) {
  const file = useRef<HTMLInputElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const [image, setImage] = useState<HTMLImageElement>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [position, setPosition] = useState(initial);
  const output = useRef<HTMLCanvasElement>(null);
  const [empty, setEmpty] = useState(true);
  const { zoom, x, y } = position;
  const scale = image ? zoom / Math.max(image.naturalWidth, image.naturalHeight) : 1;
  function move(dx: number, dy: number) {
    const bound = (n: number, extent: number) => Math.max(-extent / 2, Math.min(extent / 2, n));
    setPosition(previous => ({
      ...previous,
      x: bound(previous.x + dx, scale * image!.naturalWidth),
      y: bound(previous.y + dy, scale * image!.naturalHeight),
    }));
  }
  useEffect(() => {
    const target = canvas.current;
    const ctx = target?.getContext('2d');
    const result = output.current?.getContext('2d', { willReadFrequently: true });
    if (!image || !target || !ctx || !result) return;
    ctx.setTransform(target.width / size, 0, 0, target.height / size, 0, 0);
    const width = image.naturalWidth * scale;
    const height = image.naturalHeight * scale;
    ctx.clearRect(0, 0, size, size);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      image,
      size * ((1 - width) / 2 + x),
      size * ((1 - height) / 2 + y),
      size * width,
      size * height
    );
    result.clearRect(0, 0, size, size);
    result.imageSmoothingQuality = 'high';
    result.drawImage(target, 0, 0, size, size);
    const data = result.getImageData(0, 0, size, size).data;
    setEmpty(!data.some((value, i) => i % 4 === 3 && value > 0));
  }, [image, scale, x, y]);
  function close() {
    setImage(undefined);
    setEmpty(true);
    setError('');
    drag.current = null;
  }
  async function choose(selected: File) {
    setError('');
    setLoading(true);
    try {
      const decoded = await decode(selected);
      setPosition(initial);
      setImage(decoded);
    } catch (reason) {
      setError(
        reason instanceof Error && reason.message.startsWith('Choose')
          ? reason.message
          : 'Could not read this image. Choose another file.'
      );
    } finally {
      setLoading(false);
    }
  }
  return (
    <>
      <input
        ref={file}
        hidden
        type="file"
        accept="image/png,image/jpeg,image/webp"
        aria-label="Organization logo file"
        onChange={e => {
          const selected = e.target.files?.[0];
          e.target.value = '';
          if (selected) void choose(selected);
        }}
      />
      <button
        type="button"
        className="btn btn-secondary cursor-pointer"
        disabled={loading || busy}
        onClick={() => file.current?.click()}
      >
        <FiUpload />
        {loading ? 'Opening…' : hasLogo ? 'Replace logo' : 'Upload logo'}
      </button>
      {!image && error && (
        <p className="w-full text-sm text-(--red)" role="alert">
          {error}
        </p>
      )}
      {image && (
        <DirectoryDialog title="Adjust logo" busy={busy} onClose={close}>
          <p className="text-(--sub)">
            Drag the image or use the arrow keys to position the logo for {name}.
          </p>
          <canvas
            width={512}
            height={512}
            ref={canvas}
            tabIndex={0}
            role="img"
            aria-label="Logo crop. Move with the arrow keys."
            className="mx-auto aspect-square w-full max-w-64 touch-none cursor-grab rounded-xl border border-(--edge) bg-white active:cursor-grabbing focus-visible:border-(--focus)"
            onPointerDown={e => {
              if (!e.isPrimary || busy) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
            }}
            onPointerMove={e => {
              const start = drag.current;
              if (!start || start.id !== e.pointerId || busy) return;
              const side = e.currentTarget.clientWidth;
              move((e.clientX - start.x) / side, (e.clientY - start.y) / side);
              start.x = e.clientX;
              start.y = e.clientY;
            }}
            onLostPointerCapture={() => {
              drag.current = null;
            }}
            onKeyDown={e => {
              if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key) || busy)
                return;
              e.preventDefault();
              const step = (e.shiftKey ? 10 : 1) / size;
              move(
                e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0,
                e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0
              );
            }}
          />
          <label className="grid gap-1">
            <span className="flex justify-between">
              Zoom <span>{Math.round(zoom * 100)}%</span>
            </span>
            <input
              disabled={busy}
              type="range"
              min="0.5"
              max="4"
              step="0.01"
              value={zoom}
              className="w-full cursor-pointer accent-(--brand)"
              onChange={e => {
                const value = Number(e.target.value);
                setPosition({ zoom: value, x: (x * value) / zoom, y: (y * value) / zoom });
              }}
            />
          </label>
          <div className="flex items-center gap-3">
            <canvas
              ref={output}
              width={size}
              height={size}
              aria-hidden="true"
              className="size-9 rounded-lg border border-(--edge) bg-white"
            />
            <span className="min-w-0 flex-1 truncate font-semibold">{name}</span>
            <button
              className="text-link cursor-pointer"
              disabled={busy}
              onClick={() => setPosition(initial)}
              type="button"
            >
              <FiRefreshCw />
              Fit image
            </button>
          </div>
          {(empty || error) && (
            <p role="alert" className="text-(--red)">
              {empty ? 'Move a visible part of the logo into the frame.' : error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button
              className="btn btn-secondary cursor-pointer"
              disabled={busy}
              onClick={close}
              type="button"
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary cursor-pointer"
              disabled={busy || empty}
              onClick={async () => {
                const ctx = output.current?.getContext('2d');
                if (!ctx) return;
                if (await save(encodePixels(ctx.getImageData(0, 0, size, size).data))) close();
                else setError('Could not save this logo. Try again.');
              }}
            >
              {busy ? 'Saving…' : 'Save logo'}
            </button>
          </div>
        </DirectoryDialog>
      )}
    </>
  );
}
