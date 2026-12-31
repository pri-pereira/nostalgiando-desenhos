import { Link } from "@tanstack/react-router";
import { Tv, Flame, Radio, Zap } from "lucide-react";
import type { Show } from "@/data/shows";
import { normalizeYear } from "@/lib/normalizeCatalog";

interface DecadesBentoGridProps {
  shows: Show[];
}

export function DecadesBentoGrid({ shows }: DecadesBentoGridProps) {
  const countDecade = (targetDecade: string) => {
    return shows.filter((s) => {
      const { decade } = normalizeYear(s.year);
      return decade === targetDecade;
    }).length;
  };

  const cards = [
    {
      id: "anos-50-60",
      title: "Era de Ouro",
      subtitle: "Anos 50 & 60",
      description: "Pica-Pau clássico, Corrida Maluca, Tom & Jerry e os pioneiros da animação mundial.",
      icon: Tv,
      count: countDecade("anos-50-60"),
      iconTone: "text-primary",
      dotTone: "bg-primary",
      categoryParam: "classicos-tv-aberta",
    },
    {
      id: "anos-70",
      title: "Clássicos de Domingo",
      subtitle: "Anos 70",
      description: "O auge da Hanna-Barbera, Zé Colmeia, Scooby-Doo e as manhãs preguiçosas de TV.",
      icon: Radio,
      count: countDecade("anos-70"),
      iconTone: "text-emerald-400",
      dotTone: "bg-emerald-400",
      categoryParam: "bau-hanna-barbera",
    },
    {
      id: "anos-80",
      title: "Febre dos Anos 80",
      subtitle: "Anos 80",
      description: "Caverna do Dragão, He-Man, ThunderCats, Tokusatsu e guerreiros cósmicos inesquecíveis.",
      icon: Flame,
      count: countDecade("anos-80"),
      iconTone: "text-rose-400",
      dotTone: "bg-rose-400",
      categoryParam: "aventura-fantasia",
    },
    {
      id: "anos-90-2000",
      title: "Animes & Anos 90/2000",
      subtitle: "Anos 90 & 2000",
      description: "Cavaleiros do Zodíaco, Yu Yu Hakusho, Pokémon e a era de ouro da TV Manchete.",
      icon: Zap,
      count: countDecade("anos-90-2000"),
      iconTone: "text-accent",
      dotTone: "bg-accent",
      categoryParam: "desenhos-japoneses",
    },
  ];

  return (
    <section className="mb-12 sm:mb-16">
      <div className="flex items-end justify-between gap-3 mb-5 px-1">
        <h2 className="font-display text-xl sm:text-2xl md:text-3xl text-foreground font-extrabold tracking-tight">
          Épocas e Gerações
        </h2>

        <Link
          to="/categoria/$id"
          params={{ id: "catalogo" }}
          className="motion-physical text-xs sm:text-sm font-bold text-muted-foreground hover:text-primary shrink-0"
        >
          Ver todo o acervo →
        </Link>
      </div>

      {/* Bento Grid com hierarquia das 3 superfícies (sem degradê colorido no card inteiro) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.id}
              to="/categoria/$id"
              params={{ id: card.categoryParam }}
              className="card-physical group relative rounded-2xl p-5 bg-surface-raised border border-border hover:border-primary/55 hover:bg-surface-elevated/60 shadow-card flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between mb-4">
                  <div
                    className={`grid h-11 w-11 place-items-center rounded-xl bg-surface-elevated border border-border ${card.iconTone}`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>

                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-surface-elevated px-2.5 py-1 text-xs font-bold text-foreground border border-border">
                    <span className={`h-1.5 w-1.5 rounded-full ${card.dotTone}`} />
                    {card.subtitle}
                  </span>
                </div>

                <h3 className="font-display text-lg sm:text-xl font-extrabold text-foreground group-hover:text-primary motion-physical">
                  {card.title}
                </h3>
                <p className="mt-1.5 text-xs sm:text-sm text-muted-foreground line-clamp-2 leading-relaxed">
                  {card.description}
                </p>
              </div>

              <div className="mt-5 pt-3 border-t border-border/70 flex items-center justify-between text-xs font-bold">
                <span className="text-muted-foreground tabular-nums">
                  {card.count > 0 ? `${card.count} títulos` : "Coleção clássica"}
                </span>
                <span className="text-primary group-hover:translate-x-0.5 motion-physical">
                  Explorar →
                </span>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
