import type { ReactNode } from "react";

type ProductCarouselProps = {
  children?: ReactNode;
};

export function ProductCarousel({ children }: ProductCarouselProps) {
  return (
    <div className="product-scroll flex flex-nowrap gap-3 overflow-x-auto pb-3 snap-x snap-mandatory">{children}</div>
  );
}
