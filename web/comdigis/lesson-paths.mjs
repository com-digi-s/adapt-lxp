import assert from 'node:assert/strict';

// Web-only paths can jump to a lesson rather than to the course overview.
// Resolve against this build's catalog; never silently substitute a different page.
const sources = [
  ['sco-a27ccfba27134a238d3a93a368d8e3ca','co-0001','Was leistet die Suche, was die KI-Zusammenfassung?'],
  ['sco-edd062481a85419fb05cb868a673eca2','co-0002','Eine KI-Antwort anhand ihrer Quelle berichtigen'],
  ['sco-ba2a219edc574f7983a8fcb8a6f65d79','co-0003','Welche Aussagen aus einem KI-Text sind belegt?'],
  ['sco-f7535a2d4ca64d14b064e6d9310e6c9c','co-0002','Eine eigene Empfehlung mit Quellen belegen'],
  ['sco-95324d4ba25b424a85cd110f7ab19504','co-0002','Den eigenen Beitrag zu einem KI-Text kenntlich machen']
];

export function lessonPaths(catalog) {
  const courses=catalog.ailit.flatMap(m=>m.courses);
  const lessons=sources.map(([id,page,title])=>{
    const lesson=courses.find(c=>c.id===id)?.pages.find(p=>p.id===page);
    assert.equal(lesson?.title,title,'Lernpfad Quellenarbeit: Ziel prüfen: '+id+'/'+page);
    return {id,page};
  });
  return {ailit:[{label:'Quellenarbeit',lessons}]};
}
