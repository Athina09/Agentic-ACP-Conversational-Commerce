import type { ReactNode } from "react";

type ProductCarouselProps = {
  children?: ReactNode;
};

export function ProductCarousel({ children }: ProductCarouselProps) {
  return (
    <div className="flex gap-3 overflow-x-auto pb-2">{children}</div>
  );
}
