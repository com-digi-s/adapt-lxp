// The web dashboard is a shadow tree. Point at its live controls rather
// than the legacy player's hidden Boarding.js navigation.
export function createTour(root, syncExpanded) {
  const $ = sel => root.querySelector(sel);
  const screen = $('#screen'), modal = $('#tour'), card = $('#tourCard');
  const spot = $('#tourSpot'), next = $('#tourNext'), prev = $('#tourPrev');
  const title = $('#tourTitle'), text = $('#tourText'), count = $('#tourCount');
  const visible = node => !!node?.getClientRects().length;
  const target = selector => [...root.querySelectorAll(selector)].find(visible);
  let steps, index, returnScroll, frame;

  function route() {
    const home = !screen.hidden;
    const steps = [];
    function add(selector, label, description, compact, preview=false) {
      if (preview ? $(selector) : target(selector)) steps.push({selector, label, description, compact, preview});
    }
    add('.brand', 'Zur Lernübersicht', 'Mit dem Haussymbol kommen Sie aus jedem Kurs und Test zurück zur Übersicht.');
    if (home) {
      add('#areas', 'Lernbereich wählen', 'Mit den Pfeilen wechseln Sie zwischen digitalen Kompetenzen und KI-Kompetenz. Kurse, Tests und Lernstand wechseln mit.', '#nextArea');
    } else {
      if ($('#trail [data-level=test]')) {
        add('#trail', 'Selbsttest wechseln', 'Über den Namen des Tests können Sie zwischen Einstiegs- und Abschlusstest wechseln. Der Rundgang lässt Ihren laufenden Versuch offen.');
      } else {
        add('#trail', 'Im Kurs navigieren', 'Öffnen Sie den Namen der Lerneinheit, um zur Kursübersicht oder zu einer anderen Lerneinheit zu wechseln. Die übrigen Ebenen erreichen Sie auf kleinen Bildschirmen über die drei Punkte.');
      }
      add('#changeFrame', 'Lernbereich wechseln', 'Hier wechseln Sie zwischen digitalen Kompetenzen und KI-Kompetenz.');
    }
    add('#lookup, #openFinder', 'Suche und Glossar', 'Geben Sie einen Begriff ein. Unter „Glossar“ finden Sie die Erklärung, unter „Lerninhalte“ die passenden Stellen in den Kursen.');
    if (home) {
      add('#entry', 'Vorwissen einschätzen', 'Der Einstiegstest ist freiwillig. Sie können auch direkt ein Modul öffnen und mit einem Kurs beginnen.', '#entry .titleLine');
      add('#resume', 'Weiterlernen', 'Über diesen Eintrag kehren Sie zu der Stelle zurück, an der Sie zuletzt gelernt haben.');
      add('#list .mod > button', 'Ein Modul öffnen', 'Ein Klick auf den Modulnamen zeigt die Kurse. Der Balken zeigt, wie weit Sie im Modul sind. Testergebnisse zählen hier nicht mit.');
      add('#group0 .row', 'Einen Kurs starten', 'Ein Klick auf den Kurstitel öffnet die Kursübersicht. Dort wählen Sie eine Lerneinheit aus.', null, true);
      add('#paths .track', 'Einem Lernpfad folgen', 'Ein Lernpfad verbindet Kurse oder Lerneinheiten zu einem Thema. Wählen Sie eine Station, um direkt einzusteigen.', '#paths .trackname');
      add('.graphs > section:first-child', 'Lernpuls', 'An welchen Tagen haben Sie gelernt? Der Lernpuls zeigt Ihre Lernzeit pro Tag für die letzten sieben Tage.', '[data-do="pulse"]');
      add('.graphs > section:last-child', 'Lernradar', 'Im Lernradar sehen Sie Ihren Fortschritt je Modul. Die Prozentwerte zeigen, wie viel Sie bearbeitet haben. Sie sind keine Testnoten.', '[data-do="radar"]');
      add('#final', 'Abschlusstest', 'Hier können Sie Ihr Wissen erneut prüfen. Über das kleine „i“ neben einer Überschrift erfahren Sie mehr über den jeweiligen Bereich.', '#final .info');
    }
    add('.nLearn, #more', 'Mein Lernstand', 'Hier finden Sie abgeschlossene Kurse und Ihre Testberichte. Die Berichte können Sie als PDF herunterladen.');
    add('.nNotes', 'Meine Notizen', home
      ? 'Hier können Sie Gedanken zum Lernbereich festhalten und als Markdown-Datei herunterladen.'
      : 'Das Notizbuch öffnet Ihre Einträge. Sie können sie auch als Markdown-Datei herunterladen.');
    add('.nXp, #more', 'Erfahrungspunkte und Speicherung', 'Für abgeschlossene Lernkomponenten sammeln Sie Erfahrungspunkte (XP). Über die XP-Anzeige erfahren Sie, wo Ihr Lernstand liegt und wie Sie ihn sichern.');
    return steps;
  }

  function show(i) {
    if (i < 0 || !modal.open) return;
    if (i >= steps.length) return close();
    index = i;
    const step = steps[i];
    // Temporarily reveal the first course without changing the learner's
    // expanded modules, progress or bookmarks.
    if (step.preview) {
      $('#group0').hidden = false;
      $('#group0').previousElementSibling.setAttribute('aria-expanded', 'true');
    } else syncExpanded();
    count.textContent = (i+1) + ' von ' + steps.length;
    title.textContent = step.label;
    prev.disabled = i === 0;
    next.textContent = i === steps.length-1 ? 'Fertig' : 'Weiter';
    if (prev.disabled || !modal.contains(root.activeElement)) next.focus({preventScroll:true});
    card.scrollTop = 0;
    position();
  }

  function position() {
    if (!modal.open) return;
    const step = steps[index];
    let node = target(step.selector);
    if (!node) return close();
    const prefix = node.id !== 'more' ? '' : step.selector.startsWith('.nLearn')
      ? 'Öffnen Sie „Lernstand“ im Menü. ' : 'Öffnen Sie die XP-Anzeige im Menü. ';
    const description = prefix + step.description;
    if (text.textContent !== description) text.textContent = description;
    const width = modal.clientWidth, height = modal.clientHeight;
    const rem = parseFloat(getComputedStyle(modal).fontSize);
    const edge = rem * .65, gap = rem * 1.24, pad = rem * .26;
    const inside = screen.contains(node);
    const top = inside ? screen.getBoundingClientRect().top + edge : 0;
    card.style.maxHeight = '';
    if (step.compact && node.offsetHeight + card.offsetHeight + gap + top + edge > height) {
      node = target(step.compact) || node;
    }
    let rect = node.getBoundingClientRect();
    const available = height - (inside ? top + rect.height : rect.bottom) - edge - gap;
    if (card.offsetHeight > available) card.style.maxHeight = Math.max(available, rem * 4) + 'px';
    const h = card.offsetHeight, w = card.offsetWidth;
    const clamp = (x, min, max) => Math.max(min, Math.min(x, max));
    // Scroll only the inner dashboard, leaving its fixed header and the
    // underlying course frame in place. Prefer the side with room.
    let below = true;
    if (inside) {
      const remaining = screen.scrollHeight - screen.clientHeight - screen.scrollTop;
      const limit = height - edge;
      below = rect.bottom + h + gap <= limit ||
        (rect.top < top + gap + h && rect.bottom - remaining + gap + h <= limit);
      const min = top + (below ? 0 : gap + h);
      const max = limit - rect.height - (below ? gap + h : 0);
      screen.scrollTop += rect.top - clamp(rect.top, min, max);
      rect = node.getBoundingClientRect();
    }

    const left = Math.max(2, rect.left-pad), right = Math.min(width-2,rect.right+pad);
    Object.assign(spot.style, {
      left:left+'px', top:Math.max(2,rect.top-pad)+'px',
      width:(right-left)+'px', height:(rect.height + pad*2)+'px'
    });
    Object.assign(card.style, {
      left:clamp((left+right-w)/2,edge,width-w-edge)+'px',
      top:clamp(below ? rect.bottom + gap : rect.top - gap - h,edge,height-h-edge)+'px'
    });
  }

  function reposition() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(position);
  }
  function start() {
    if (modal.open) return;
    returnScroll = screen.scrollTop;
    steps = route();
    modal.showModal();
    show(0);
    window.addEventListener('resize',reposition);
    document.fonts.ready.then(reposition);
  }
  function close() {
    if (!modal.open) return;
    window.removeEventListener('resize',reposition);
    cancelAnimationFrame(frame);
    syncExpanded();
    modal.close();
    screen.scrollTop = returnScroll;
    target('.nHelp, #more')?.focus({preventScroll:true});
  }
  next.onclick = () => show(index+1);
  prev.onclick = () => show(index-1);
  $('#tourClose').onclick = close;
  modal.addEventListener('click', e => { if (e.target === modal) close(); });
  modal.addEventListener('cancel', e => {e.preventDefault();close()});
  modal.addEventListener('keydown', e => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      show(index+(e.key === 'ArrowRight'?1:-1));
    }
  });
  return {start,close};
}
