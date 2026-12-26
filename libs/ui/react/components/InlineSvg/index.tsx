import { loadIcon } from "../../../icon-pack.ts";
import { cx } from "libs/ui/react/utils/styling";
import { forwardRef, type HTMLAttributes, useEffect, useState } from "react";

import cs from "./index.module.css";

interface Props extends HTMLAttributes<HTMLElement> {
  src: string;
}

const InlineSVG = forwardRef<HTMLElement, Props>(({ src, className, ...rest }, ref) => {
  const [svgContent, setSvgContent] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    loadIcon(src).then((svg) => {
      if (active) setSvgContent(svg);
    }).catch(console.error);
    return () => {
      active = false;
    };
  }, [src]);

  return (
    <i
      ref={ref}
      {...rest}
      className={cx(cs.inlineSvg, className)}
      dangerouslySetInnerHTML={{ __html: svgContent ?? "" }}
    />
  );
});

export default InlineSVG;
