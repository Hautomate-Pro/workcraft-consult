import { Menu, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { navLinks, siteContent } from "../content";
import { useAuth } from "../lib/auth";
import { Button } from "./Button";
import { Container } from "./Container";
import { NotificationBell } from "./NotificationBell";
import { ThemeToggle } from "./ThemeToggle";

const instructorWorkspaceLinks = [
  { to: "/dashboard", label: "Dashboard" },
  { to: "/instructor/resources", label: "Course resources" },
  { to: "/instructor/sessions", label: "Class sessions" },
  { to: "/instructor/projects", label: "Project work" },
  { to: "/gradebook", label: "Gradebook" },
];

function useIsDesktop() {
  const query = "(min-width: 1024px)";
  const [matches, setMatches] = useState(() => (typeof window === "undefined" ? true : window.matchMedia(query).matches));
  useEffect(() => {
    const media = window.matchMedia(query);
    const onChange = () => setMatches(media.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);
  return matches;
}

export function Navbar() {
  const isDesktop = useIsDesktop();
  const [menuOpen, setMenuOpen] = useState(false);
  const { user, signOut } = useAuth();
  const navigate = useNavigate();

  const primaryNavLinks = user?.role === "instructor" ? instructorWorkspaceLinks : navLinks;
  const areaPath = user?.role === "admin" ? "/admin" : "/dashboard";
  const areaLabel = user?.role === "admin" ? "Admin" : "Dashboard";

  async function handleSignOut() {
    setMenuOpen(false);
    await signOut();
    navigate("/");
  }

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `rounded-md px-2 py-2 text-sm font-semibold transition hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${isActive ? "text-accent" : "text-muted"}`;

  return (
    <header className="sticky top-0 z-50 border-b border-line bg-bg/90 backdrop-blur-xl">
      <Container className="flex min-h-[72px] items-center justify-between gap-5">
        <Link to="/" className="flex shrink-0 items-center gap-2.5 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
          <img src="/brand/logo-mark.png" alt="" className="h-9 w-9 object-contain" />
          <span className="leading-tight">
            <span className="block font-display text-sm font-bold text-fg">{siteContent.wordmark}</span>
            <span className="block text-[9px] font-semibold tracking-[0.24em] text-muted">{siteContent.descriptor}</span>
          </span>
        </Link>

        <nav
          aria-label={user?.role === "instructor" ? "Instructor workspace navigation" : "Main navigation"}
          className="hidden items-center gap-1 lg:flex"
        >
          {primaryNavLinks.map((link) => (
            <NavLink key={link.to} to={link.to} end={link.to === "/"} className={linkClass}>
              {link.label}
            </NavLink>
          ))}
        </nav>

        <div className="hidden shrink-0 items-center gap-2 lg:flex">
          <ThemeToggle />
          {user && isDesktop && <NotificationBell />}
          {user ? (
            <>
              {user.role !== "instructor" && (
                <Link to={areaPath} className="px-2 text-sm font-semibold text-muted transition hover:text-accent">
                  {areaLabel}
                </Link>
              )}
              <button
                type="button"
                onClick={handleSignOut}
                className="px-2 text-sm font-semibold text-muted transition hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              >
                Sign out
              </button>
            </>
          ) : (
            <Link to="/learner-portal" className="px-2 text-sm font-semibold text-muted transition hover:text-accent">
              Learner portal
            </Link>
          )}
          <Button to="/register-interest" className="min-h-10 px-3 py-2 text-xs">
            Register interest
          </Button>
        </div>

        <div className="flex items-center gap-1 lg:hidden">
          <ThemeToggle />
          {user && !isDesktop && <NotificationBell />}
          <button
            type="button"
            aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={menuOpen}
            aria-controls="mobile-navigation"
            onClick={() => setMenuOpen((open) => !open)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-fg hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          >
            {menuOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
          </button>
        </div>
      </Container>

      {menuOpen && (
        <nav id="mobile-navigation" aria-label="Mobile navigation" className="border-t border-line bg-bg px-5 py-4 lg:hidden">
          <div className="mx-auto flex max-w-7xl flex-col gap-1">
            {primaryNavLinks.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.to === "/"}
                onClick={() => setMenuOpen(false)}
                className={({ isActive }) =>
                  `rounded-lg px-3 py-3 text-sm font-semibold ${isActive ? "bg-surface text-accent" : "text-fg hover:bg-surface"}`
                }
              >
                {link.label}
              </NavLink>
            ))}
            {user ? (
              <>
                {user.role !== "instructor" && (
                  <Link to={areaPath} onClick={() => setMenuOpen(false)} className="rounded-lg px-3 py-3 text-sm font-semibold text-fg hover:bg-surface">
                    {areaLabel}
                  </Link>
                )}
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="rounded-lg px-3 py-3 text-left text-sm font-semibold text-fg hover:bg-surface"
                >
                  Sign out
                </button>
              </>
            ) : (
              <Link to="/learner-portal" onClick={() => setMenuOpen(false)} className="rounded-lg px-3 py-3 text-sm font-semibold text-fg hover:bg-surface">
                Learner portal
              </Link>
            )}
            <Button to="/register-interest" onClick={() => setMenuOpen(false)} className="mt-2">
              Register interest
            </Button>
          </div>
        </nav>
      )}
    </header>
  );
}
