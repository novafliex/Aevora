import { useLayoutEffect, useRef } from "preact/hooks";
import { Outlet, useLocation } from "react-router";

import { EditDesktop } from "../../modules/aevora/EditDesktop.tsx";
import { Header } from "../header/index.tsx";
import { Navigation, pages } from "../navigation/index.tsx";
import { useTranslation } from "react-i18next";

export function Layout() {
  const location = useLocation();
  const contentRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    // Scroll to the top of the page when the route changes
    contentRef.current?.scrollTo({ top: 0, left: 0, behavior: "instant" });
    if (location.hash && location.pathname !== "/components") {
      const anchor = document.getElementById(location.hash.slice(1));
      if (anchor) {
        for (let node = anchor.parentElement; node; node = node.parentElement) {
          if (node instanceof HTMLDetailsElement) node.open = true;
        }
        anchor.scrollIntoView({ block: "start" });
      }
    }
  }, [location.pathname, location.hash]);

  const page = pages.find(([path]) => path === location.pathname);
  const { i18n } = useTranslation();
  const zh = i18n.language.startsWith("zh");
  return (
    <div className="studio">
      <Navigation />
      <Header />
      <div ref={contentRef} className="canvas" data-page={page?.[0].slice(1)}>
        {page && (
          <div className="pageHead">
            <div>
              <h1>{zh ? page[1] : page[2]}</h1>
              {zh && page[0] !== "/desktop" && <p>{page[3]}</p>}
            </div>
            {page[0] === "/desktop" && <EditDesktop zh={zh} />}
          </div>
        )}
        <Outlet />
      </div>
    </div>
  );
}
