/* P'tit Bout — REGISTRE DES TYPES D'ÉVÉNEMENTS
 *
 * C'est ici qu'on ajoute un nouveau type (bain, sortie, pleurs, tire-lait...).
 * Rien d'autre à modifier : formulaire, journal, synchro et stockage sont génériques.
 *
 *  id        identifiant stocké en base (ne plus le changer une fois utilisé)
 *  label     nom affiché
 *  icon      emoji
 *  color     catégorie de couleur (sleep | feed | breast | diaper | wake | solid | health | other)
 *  group     regroupement dans le menu "Ajouter"
 *  timer     true = peut être lancé en chrono (en cours, visible par tous)
 *  hasEnd    true = a une heure de fin (durée)
 *  quick     true = bouton rapide sur l'écran d'accueil
 *  fields    champs propres au type, stockés dans event.data
 *            type: choice | number | volume | text | textarea | bool
 *  describe  texte court affiché dans le journal
 */
(function () {
  const PB = (window.PB = window.PB || {});
  const u = PB.u;

  const pick = (opts, v) => { const o = (opts || []).find((x) => x[0] === v); return o ? o[1] : v; };

  const REASONS = [['hunger', 'Faim'], ['diaper', 'Couche'], ['teeth', 'Dents'], ['sick', 'Malade'], ['nightmare', 'Pleurs / cauchemar'], ['noise', 'Bruit'], ['unknown', 'Inconnue'], ['other', 'Autre']];
  const SOOTHE = [['bottle', 'Biberon'], ['breast', 'Tétée'], ['rocked', 'Bercé'], ['pacifier', 'Tétine'], ['alone', 'Seul']];

  const TYPES = [
    {
      id: 'sleep', label: 'Dodo', icon: '🌙', color: 'sleep', group: 'Sommeil', timer: true, hasEnd: true, quick: true,
      fields: [
        { k: 'kind', label: 'Type', type: 'choice', options: [['nap', 'Sieste'], ['night', 'Nuit']], auto: 'sleepKind' },
        { k: 'place', label: 'Lieu', type: 'choice', options: [['bed', 'Lit'], ['arms', 'Bras'], ['stroller', 'Poussette'], ['car', 'Voiture'], ['carrier', 'Porte-bébé'], ['other', 'Autre']] },
        { k: 'fall_asleep_min', label: "Temps d'endormissement", type: 'number', unit: 'min', step: 1, min: 0 },
      ],
      describe: (e) => {
        const k = e.data.kind === 'night' ? 'Nuit' : 'Sieste';
        return e.end_at ? `${k} · ${u.dur(u.ts(e.end_at) - u.ts(e.start_at))}` : `${k} en cours`;
      },
    },
    {
      id: 'night_waking', label: 'Réveil nocturne', icon: '👀', color: 'wake', group: 'Sommeil', timer: true, hasEnd: true, quick: true,
      fields: [
        { k: 'reason', label: 'Raison (facultatif)', type: 'choice', options: REASONS },
        { k: 'soothing', label: 'Rendormi par', type: 'choice', options: SOOTHE },
      ],
      describe: (e) => {
        const d = e.end_at ? u.dur(u.ts(e.end_at) - u.ts(e.start_at)) : 'en cours';
        return `${d}${e.data.reason ? ' · ' + pick(REASONS, e.data.reason) : ''}`;
      },
    },
    {
      id: 'bottle', label: 'Biberon', icon: '🍼', color: 'feed', group: 'Repas', quick: true,
      fields: [
        { k: 'amount_ml', label: 'Quantité bue', type: 'volume', required: true },
        { k: 'milk', label: 'Lait', type: 'choice', options: [['formula', 'En poudre'], ['breast', 'Maternel'], ['mixed', 'Mélange']], required: true, remember: true },
        { k: 'offered_ml', label: 'Quantité préparée', type: 'volume' },
      ],
      describe: (e) => `${PB.fmtVolume(e.data.amount_ml)} · ${pick([['formula', 'lait en poudre'], ['breast', 'lait maternel'], ['mixed', 'mélange']], e.data.milk) || ''}`,
    },
    {
      id: 'breast', label: 'Tétée', icon: '🤱', color: 'breast', group: 'Repas', timer: true, hasEnd: true, quick: false,
      fields: [{ k: 'side', label: 'Sein', type: 'choice', options: [['L', 'Gauche'], ['R', 'Droit'], ['LR', 'Les deux']] }],
      describe: (e) => `${e.end_at ? u.dur(u.ts(e.end_at) - u.ts(e.start_at)) : 'en cours'}${e.data.side ? ' · ' + pick([['L', 'gauche'], ['R', 'droit'], ['LR', 'les deux']], e.data.side) : ''}`,
    },
    {
      id: 'solid', label: 'Repas solide', icon: '🥕', color: 'solid', group: 'Repas', quick: false,
      fields: [
        { k: 'food', label: 'Aliment(s)', type: 'text', required: true, suggest: true, placeholder: 'ex. carotte, pomme' },
        { k: 'amount', label: 'Quantité', type: 'choice', options: [['taste', 'Goûté'], ['little', 'Un peu'], ['half', 'La moitié'], ['all', 'Tout']] },
        { k: 'first_time', label: 'Première fois pour cet aliment', type: 'bool' },
        { k: 'reaction', label: 'Réaction', type: 'choice', options: [['none', 'Aucune'], ['likes', 'Aime'], ['dislikes', "N'aime pas"], ['rash', 'Rougeurs'], ['vomit', 'Vomi'], ['digest', 'Troubles digestifs'], ['other', 'Autre']] },
      ],
      describe: (e) => `${e.data.food || ''}${e.data.first_time ? ' · 1ʳᵉ fois' : ''}`,
    },
    {
      id: 'diaper', label: 'Change', icon: '🧷', color: 'diaper', group: 'Change', quick: true,
      fields: [
        { k: 'content', label: 'Contenu', type: 'choice', options: [['pee', 'Pipi'], ['poo', 'Selles'], ['both', 'Pipi + selles'], ['dry', 'Sec']], required: true },
        { k: 'aspect', label: 'Aspect des selles', type: 'choice', options: [['normal', 'Normal'], ['liquid', 'Liquide'], ['hard', 'Dur'], ['unusual', 'Couleur inhabituelle']], showIf: (d) => d.content === 'poo' || d.content === 'both' },
        { k: 'rash', label: 'Rougeurs / érythème', type: 'bool' },
      ],
      describe: (e) => pick([['pee', 'Pipi'], ['poo', 'Selles'], ['both', 'Pipi + selles'], ['dry', 'Sec']], e.data.content) + (e.data.rash ? ' · rougeurs' : ''),
    },
    {
      id: 'temperature', label: 'Température', icon: '🌡️', color: 'health', group: 'Santé', quick: false,
      fields: [
        { k: 'celsius', label: 'Température', type: 'number', unit: '°C', step: 0.1, min: 34, max: 43, required: true },
        { k: 'method', label: 'Méthode', type: 'choice', options: [['rectal', 'Rectale'], ['ear', 'Auriculaire'], ['axillary', 'Axillaire'], ['forehead', 'Frontale']], remember: true },
      ],
      describe: (e) => `${u.fmtNum(e.data.celsius, 1)} °C`,
    },
    {
      id: 'medication', label: 'Médicament', icon: '💊', color: 'health', group: 'Santé', quick: false,
      fields: [
        { k: 'name', label: 'Médicament', type: 'text', required: true, suggest: true, placeholder: 'ex. vitamine D' },
        { k: 'dose', label: 'Dose donnée (telle que prescrite)', type: 'text', suggest: true, placeholder: 'ex. 1 goutte, 2,5 ml' },
      ],
      describe: (e) => `${e.data.name || ''}${e.data.dose ? ' · ' + e.data.dose : ''}`,
    },
    {
      id: 'symptom', label: 'Symptôme', icon: '🤧', color: 'health', group: 'Santé',
      fields: [{ k: 'what', label: 'Symptôme', type: 'text', required: true, suggest: true, placeholder: 'ex. nez bouché, toux' }],
      describe: (e) => e.data.what || '',
    },
    {
      id: 'nose', label: 'Mouche-nez', icon: '👃', color: 'health', group: 'Santé',
      fields: [{ k: 'saline', label: 'Avec sérum physiologique', type: 'bool' }],
      describe: (e) => (e.data.saline ? 'avec sérum phy.' : ''),
    },
    {
      id: 'growth', label: 'Mesures', icon: '📏', color: 'other', group: 'Santé',
      fields: [
        { k: 'weight_kg', label: 'Poids', type: 'number', unit: 'kg', step: 0.01, min: 1, max: 30 },
        { k: 'height_cm', label: 'Taille', type: 'number', unit: 'cm', step: 0.1, min: 30, max: 130 },
        { k: 'head_cm', label: 'Périmètre crânien', type: 'number', unit: 'cm', step: 0.1, min: 25, max: 60 },
      ],
      describe: (e) => [e.data.weight_kg && `${u.fmtNum(e.data.weight_kg, 2)} kg`, e.data.height_cm && `${u.fmtNum(e.data.height_cm, 1)} cm`, e.data.head_cm && `PC ${u.fmtNum(e.data.head_cm, 1)} cm`].filter(Boolean).join(' · '),
    },
    {
      id: 'bath', label: 'Bain', icon: '🛁', color: 'other', group: 'Soins', fields: [], describe: () => '',
    },
    {
      id: 'milestone', label: 'Première fois', icon: '⭐', color: 'other', group: 'Souvenirs',
      fields: [{ k: 'title', label: 'Quoi ?', type: 'text', required: true, placeholder: 'ex. premier sourire, s’est retourné' }],
      describe: (e) => e.data.title || '',
    },
    {
      id: 'note', label: 'Note', icon: '📝', color: 'other', group: 'Souvenirs', fields: [], describe: () => '',
    },
    // ---- types techniques (non affichés dans le menu) ----
    { id: 'check', label: 'Checklist', icon: '✅', color: 'other', hidden: true, fields: [], describe: (e) => e.data.title || '' },
  ];

  const byId = {};
  TYPES.forEach((t) => (byId[t.id] = t));
  const UNKNOWN = { id: '?', label: 'Autre', icon: '•', color: 'other', fields: [], describe: () => '' };

  PB.types = {
    all: TYPES,
    get: (id) => byId[id] || Object.assign({}, UNKNOWN, { id, label: id }),
    visible: () => TYPES.filter((t) => !t.hidden),
    pick,
  };

  // Volume : stocké en ml, affiché selon le réglage (cl ou ml)
  PB.fmtVolume = function (ml) {
    if (ml == null || ml === '') return '—';
    const unit = (PB.store && PB.store.setting('volumeUnit')) || 'ml';
    return unit === 'cl' ? `${u.fmtNum(ml / 10, 1)} cl` : `${Math.round(ml)} ml`;
  };
})();
