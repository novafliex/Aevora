import { useLayoutEffect, useRef } from "preact/hooks";
import { Outlet, useLocation } from "react-router";

import { Header } from "../header/index.tsx";
import { Navigation, pages } from "../navigation/index.tsx";
import { useTranslation } from "react-i18next";

export function Layout() {
  const location = useLocation();
  const contentRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    // Scroll to the top of the page when the route changes
    contentRef.current?.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [location.pathname]);

  const page = pages.find(([path]) => path === location.pathname);
  const { i18n } = useTranslation();
  const zh = i18n.language.startsWith("zh");
  return (
    <div className="studio">
      <Navigation />
      <Header />
      <div ref={contentRef} className="canvas">
        {page && (
          <div className="pageHead">
            <div>
              <h1>{zh ? page[1] : page[2]}</h1>
              <p>{zh ? page[3] : page[2]}</p>
            </div>
          </div>
        )}
        <Outlet />
      </div>
    </div>
  );
}
