import { useLayoutEffect, useRef } from "preact/hooks";
import { Outlet, useLocation } from "react-router";

import { Header } from "../header/index.tsx";
import { Navigation } from "../navigation/index.tsx";
import { pages } from "../navigation/index.tsx";
import { useTranslation } from "react-i18next";

export function Layout() {
  const location = useLocation();
  const contentRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    // Scroll to the top of the page when the route changes
    contentRef.current?.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [location.pathname]);

  const page = pages.find(([path]) => path === location.pathname);
  const zh = useTranslation().i18n.language.startsWith("zh");
  return (
    <div className="studio">
      <Navigation />
      <Header />
      <div ref={contentRef} className="canvas">
        {page && (
          <div className="heading">
            <h1>{zh ? page[1] : page[2]}</h1>
            {zh && <span>{page[3]}</span>}
            <hr />
            {zh && <small>⁄⁄　{page[2]}</small>}
          </div>
        )}
        <Outlet />
      </div>
    </div>
  );
}
