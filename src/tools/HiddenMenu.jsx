import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  Search,
  X,
  Home,
  Brain,
  Grid2x2Check as TableOK,
  Image as IconImage,
  ImageUpscale,
  PenLine,
  FileCode2,
  ShieldCheck,
  PenTool as IconPen,
  ScanText,
  FileCode as IconFile,
  ListChecks,
  EyeOff,
  ArrowRight,
} from 'lucide-react';

const ALL_ROUTES = [
  { to: '/', title: 'Dashboard principal', category: 'Accueil', icon: Home, color: 'bg-slate-700', hidden: false },
  { to: './tools/QuizAuthorApp', title: 'Concepteur de quiz', category: 'Moodle Quiz', icon: ListChecks, color: 'bg-emerald-400', hidden: true },
  { to: './tools/Quiz_app', title: 'Générateur de XML quiz', category: 'Moodle Quiz', icon: FileCode2, color: 'bg-emerald-500', hidden: false },
  { to: './tools/XMLtoPDFApp', title: 'Convertisseur Quiz vers Docx/Pdf', category: 'Moodle Quiz', icon: IconFile, color: 'bg-emerald-600', hidden: false },
  { to: './tools/AuditScript', title: "Outil d'auto-contrôle", category: 'Userscript', icon: ShieldCheck, color: 'bg-pink-400', hidden: false },
  { to: './tools/AttoCustomApp', title: 'Éditeur personnalisé (ATTO / TinyMCE)', category: 'Userscript', icon: IconPen, color: 'bg-pink-300', hidden: false },
  { to: './tools/GiottoeditorApp', title: 'Éditeur personnalisé (Giotto)', category: 'Userscript', icon: ScanText, color: 'bg-red-400', hidden: false },
  { to: './tools/media_extract', title: "Resize et extracteur d'images", category: 'Image', icon: ImageUpscale, color: 'bg-sky-600', hidden: true },
  { to: './tools/Mockup_app', title: 'Mock-up Studio', category: 'Image', icon: IconImage, color: 'bg-sky-600', hidden: false },
  { to: './tools/AN_Image', title: 'Assistant accessibilité des images', category: 'Accessibilité', icon: Brain, color: 'bg-blue-600', hidden: true },
  { to: './tools/AN_tableau', title: 'Assistant accessibilité des tableaux', category: 'Accessibilité', icon: TableOK, color: 'bg-indigo-600', hidden: true },
  { to: './tools/AN_Annotation', title: 'Éditeur de schémas', category: 'Accessibilité / Image', icon: PenLine, color: 'bg-cyan-600', hidden: true },
];

export default function HiddenMenu() {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const inputRef = useRef(null);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const handleKeyDown = (e) => {
      // Ctrl + < (gère la touche '<' ainsi que le code physique IntlBackslash sur clavier AZERTY)
      if (e.ctrlKey && !e.altKey && !e.shiftKey && (e.key === '<' || e.code === 'IntlBackslash')) {
        e.preventDefault();
        setIsOpen((prev) => !prev);
        return;
      }

      if (e.key === 'Escape' && isOpen) {
        setIsOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const filteredRoutes = ALL_ROUTES.filter(
    (route) =>
      route.title.toLowerCase().includes(query.toLowerCase()) ||
      route.category.toLowerCase().includes(query.toLowerCase()) ||
      route.to.toLowerCase().includes(query.toLowerCase())
  );

  const handleSelect = (path) => {
    navigate(path);
    setIsOpen(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/50 backdrop-blur-xs pt-20 p-4"
      onClick={() => setIsOpen(false)}
    >
      <div
        className="w-full max-w-xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Barre de recherche */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-100">
          <Search size={18} className="text-slate-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher un outil ou une route..."
            className="w-full text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none bg-transparent"
          />
          <kbd className="hidden sm:inline-block px-2 py-0.5 text-[10px] font-mono font-bold text-slate-400 bg-slate-100 rounded">
            ESC
          </kbd>
          <button
            onClick={() => setIsOpen(false)}
            className="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
          >
            <X size={18} />
          </button>
        </div>

        {/* Liste des outils */}
        <div className="max-h-[60vh] overflow-y-auto p-2 space-y-1">
          {filteredRoutes.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-400">
              Aucun outil trouvé pour « {query} »
            </div>
          ) : (
            filteredRoutes.map((route) => {
              const Icon = route.icon;
              const isCurrent = location.pathname === route.to;

              return (
                <button
                  key={route.to}
                  onClick={() => handleSelect(route.to)}
                  className={`w-full flex items-center justify-between p-2.5 rounded-xl text-left transition-colors group ${
                    isCurrent
                      ? 'bg-indigo-50 text-indigo-900'
                      : 'hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`p-2 rounded-lg text-white shrink-0 ${route.color}`}>
                      <Icon size={16} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold truncate">{route.title}</span>
                        {route.hidden && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-700 shrink-0">
                            <EyeOff size={10} /> Caché
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <ArrowRight
                    size={16}
                    className={`shrink-0 transition-transform ${
                      isCurrent
                        ? 'text-indigo-600'
                        : 'text-slate-300 opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 group-hover:text-indigo-500'
                    }`}
                  />
                </button>
              );
            })
          )}
        </div>

        {/* Pied de modale */}
        <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
          <span>Menu rapide développeur</span>
          <span>
            Raccourci : <kbd className="font-mono font-bold text-slate-600">Ctrl + &lt;</kbd>
          </span>
        </div>
      </div>
    </div>
  );
}