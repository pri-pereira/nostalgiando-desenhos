import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { Home, Radio, Shuffle, Sparkles, Crown } from "lucide-react";
import { getCachedShows } from "@/data/shows";

export function MobileBottomNav() {
  const location = useLocation();
  const navigate = useNavigate();
  const currentPath = location.pathname;

  // Sorteio aleatório para o botão central
  const handleRandomTune = () => {
    const shows = getCachedShows();
    if (shows && shows.length > 0) {
      const randomIndex = Math.floor(Math.random() * shows.length);
      const chosen = shows[randomIndex];
      if (chosen?.slug) {
        navigate({
          to: "/assistir/$slug",
          params: { slug: chosen.slug },
          search: { autoplay: true } as any,
        });
      }
    } else {
      navigate({ to: "/" });
    }
  };

  const navItems = [
    {
      to: "/",
      label: "Início",
      icon: Home,
      isActive: currentPath === "/",
    },
    {
      to: "/ao-vivo",
      label: "Ao Vivo",
      icon: Radio,
      isActive: currentPath === "/ao-vivo",
      isLiveHighlight: true,
    },
    {
      action: handleRandomTune,
      label: "Sintonizar",
      icon: Shuffle,
      isSpecial: true,
    },
    {
      to: "/pedidos",
      label: "Pedidos",
      icon: Sparkles,
      isActive: currentPath === "/pedidos",
    },
    {
      to: "/vip",
      label: "VIP",
      icon: Crown,
      isActive: currentPath === "/vip",
      isVipHighlight: true,
    },
  ];

  return (
    <nav className="sm:hidden fixed bottom-0 left-0 right-0 z-40 surface-glass border-t border-border pb-[calc(env(safe-area-inset-bottom,8px)+6px)] pt-1.5 px-3 shadow-card">
      <div className="flex items-center justify-around max-w-md mx-auto">
        {navItems.map((item, idx) => {
          if (item.isSpecial) {
            return (
              <button
                key={idx}
                onClick={item.action}
                className="btn-physical flex flex-col items-center justify-center -mt-5 relative cursor-pointer"
                title="Sintonizar TV"
              >
                <div className="h-12 w-12 rounded-2xl bg-primary text-primary-foreground grid place-items-center shadow-card border-2 border-background">
                  <Shuffle className="h-5 w-5" />
                </div>
                <span className="text-[10px] font-extrabold text-primary mt-1">
                  {item.label}
                </span>
              </button>
            );
          }

          const Icon = item.icon;
          const active = item.isActive;

          return (
            <Link
              key={idx}
              to={item.to as any}
              params={item.params as any}
              className={`btn-physical flex flex-col items-center justify-center py-1 px-2.5 rounded-xl ${
                active
                  ? "text-primary font-extrabold"
                  : item.isVipHighlight
                  ? "text-accent font-bold"
                  : "text-muted-foreground hover:text-foreground font-semibold"
              }`}
            >
              <div className="relative">
                <Icon
                  className={`h-5 w-5 ${
                    active
                      ? "text-primary"
                      : item.isVipHighlight
                      ? "text-accent"
                      : (item as any).isLiveHighlight
                      ? "text-rose-400"
                      : ""
                  }`}
                />
                {(item as any).isLiveHighlight && (
                  <span className="absolute -top-0.5 -right-0.5 h-1.5 w-1.5 rounded-full bg-rose-500" />
                )}
              </div>
              <span className="text-[10px] mt-0.5 tracking-tight">{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

