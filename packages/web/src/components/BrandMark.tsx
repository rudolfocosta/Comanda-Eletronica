export function BrandMark({ small = false }: { small?: boolean }) {
  return (
    <img
      alt=""
      aria-hidden="true"
      className={`shrink-0 rounded-sm object-contain ${small ? 'h-8 w-8' : 'h-10 w-10'}`}
      src="/comandim-symbol.png"
    />
  );
}
