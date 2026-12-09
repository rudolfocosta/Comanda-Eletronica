export function BrandMark({ small = false }: { small?: boolean }) {
  return (
    <span className={`grid shrink-0 place-items-center rounded-sm bg-brand text-white ${small ? 'h-8 w-8 text-sm' : 'h-10 w-10 text-lg'} font-semibold`} aria-hidden="true">C</span>
  );
}
