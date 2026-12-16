// The site may set window.pejvakContent before these deferred scripts run.
// Keep the approved line break and Persian kasra. No event is assumed.
window.pejvakContent ??= {
  title: ['پژواک','موسیقیِ درون تو'],
  labels: {discover:'از کجا شروع کنم؟',learn:'سازها و دوره‌ها',kids:'موسیقی کودک'},
  instruments:['piano','setar','violin','guitar'],
  rotateEvery:1, showHint:true, showFeatured:true,
  events:[], featuredId:null
}
window.Pejvak = {
  sound: {source:'synth', bpm:72, master:.45, tapSlop:9},
  // Eighth-note addresses in the repeating phrase.
  cues:{0:'discover',16:'kids',24:'featured'}
}
// Beats 2 and 4 of each bar leave the downbeat free for the other controls.
for(let eighth=2;eighth<32;eighth+=4)Pejvak.cues[eighth]='learn'
