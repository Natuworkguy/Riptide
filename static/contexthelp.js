// Learn about the thing under your pointer without doing anything to it.
// Registered before the editor's event handlers: the Help shortcut also works in
// settings, popovers, and scene tools which normally own the pointer.
const ContextHelp = (() => {
  const ACTION = 'Explain a control';
  const BLOCK = '#contextHelpShield,#contextHelpBanner,#contextHelpOutline';
  const control = 'button,input,textarea,select,option,a,summary,[role="button"],[role="menuitem"],[role="checkbox"],[role="switch"],[role="tab"],[role="slider"],[contenteditable],label,[data-cmd],[data-act],[data-m],[data-add],[data-v],[data-tool]';
  const layers = {text:'title',rect:'add-shape',ellipse:'add-shape',polygon:'shapes',star:'shapes',arc:'shapes',blob:'ink-blob',path:'pen',image:'image-mode',video:'video-in',world:'world',shape3d:'shapes3d',model:'model',camera:'camera',figure:'figure',character:'character',adjust:'adjust-layer',particles:'particles',speedlines:'speedlines',through:'through',group:'groups'};
  const parts = {camera:'shots',light:'softlights',character:'character',person:'people3d',human:'make-person',mannequin:'mannequin',cloth:'cloth-motion',emitter:'3d-emitters',particles:'3d-emitters',mesh:'mesh',model:'model',sketch:'model-sketch',group:'groups',terrain:'world',label:'scene-editor',box:'model-first',cylinder:'model-first',sphere:'model-first',cone:'model-first',torus:'model-first',capsule:'model-first',truss:'shapes3d',softbox:'softlights',rigid:'3d-rigid-bodies'};
  const ids = {new:'save-open',open:'save-open',save:'save-open',undo:'undo',redo:'undo',history:'undo',export:'export',help:'context-help',guideBtn:'context-help',prefsBtn:'context-help',filmDeskBtn:'film-desk',typeStudio:'typography-studio',drawTool:'ink-tour',add3d:'world',mode:'tour',assetUpload:'import',asize:'canvas',aw:'canvas',ah:'canvas',aswap:'canvas',aresize:'canvas',play:'scrub',toStart:'playhead',toEnd:'playhead',prevFrame:'playhead',nextFrame:'playhead',loop:'scrub',snap:'snapping',zoomIn:'zoom-tl',zoomOut:'zoom-tl',zoomFit:'zoom-tl',graph:'graph',guides:'safe'};
  const properties = {
    x:'select-move',y:'select-move',z:'layer3d',w:'add-shape',h:'add-shape',rotation:'select-move',scale:'select-move',sx:'squash',sy:'squash',opacity:'adjust-basic',
    fill:'add-shape',color:'materials3d',stroke:'add-shape',strokeWidth:'add-shape',grad:'gradient',gradAngle:'gradient',gradMorph:'gradient-morph',radius:'add-shape',
    text:'title',font:'fonts',size:'fonts',weight:'fonts',spacing:'text-style',lineh:'text-style',align:'text-style',tcase:'text-style',wordTimes:'words',reveal:'kinetic',retype:'kinetic',
    blur:'blur-shadow',shadow:'blur-shadow',zblur:'zoomblur',rgb:'rgb',echo:'echo',film:'film',mask:'masks',matte:'matte',chroma:'keying',expo:'exposure',gamma:'exposure',lut:'luts',vig:'vignette',
    at:'scene-editor',turn:'scene-editor',finish:'materials3d',rough:'materials3d',roughness:'materials3d',metal:'materials3d',metalness:'materials3d',ior:'materials3d',glow:'materials3d',power:'softlights',light:'softlights',
    focal:'lens',fov:'lens',focus:'lens',aperture:'lens',filmResponse:'lens',dof:'lens',orbit:'camera',tilt:'camera',dolly:'camera',zoom:'camera',follow:'follow-cam'
  };
  const modelKeys = {edit:'model-shape',sculpt:'model-sculpt',join:'model-combine',cut:'model-combine',overlap:'model-combine',mirror:'model-mirror',lock:'model-exact',floor:'model-exact',centre:'model-exact',keys:'model-keys',learn:'3d-workspace-basics',video:'model-video',image:'model-video',uv:'model-uv-layout',armature:'model-armature'};
  const panelGuides = {'transform':'select-move','constraints':'align','corner pin':'tracking','warp':'mesh','lens':'lens','crop':'photo-crop','frame':'frames','layout grid':'auto-layout','drawing':'ink-tour','outline':'pen','style':'add-shape','text':'text-style','changing words':'words','pose':'figure','physics':'physics','clip':'trim','vertical short':'export-vertical','speed lines':'speedlines','particles':'particles','shoot through':'through','effects':'blur-shadow','light rays':'weather','layer styles':'blur-shadow','echo':'echo','repeat':'keyframes','16 mm film':'film','fluted glass':'fluted','cut out':'cutout','adjust':'adjust-basic','green screen':'keying','luma key':'keying','mask':'masks','grade':'exposure','colour wheels':'wheels','develop':'photo-light','curves':'curves','colour mixer':'photo-mixer','healing':'photo-heal','local adjustments':'photo-brush','change one colour':'keep-colour','tone':'exposure','keep one colour':'keep-colour','vignette and lut':'luts','armature':'model-armature','uv layout':'model-uv-layout','weather':'weather','sky':'world','ground':'world'};
  const sceneActs = {add:'scene-editor',snap:'model-exact',play:'scrub',shot:'export-image',done:'scene-editor',dup:'duplicate',wrap:'groups',ungroup:'groups',del:'scene-editor',speedlock:'first-person'};
  const settings = {
    size:['Default size','New projects start at the selected canvas size. This does not resize the open project.','canvas'],
    motion:['Interface motion','Changes how panels and menus animate. Calm reduces interface motion; it does not disable animation in your film.',''],
    server:['Working server','Choose where supported heavy jobs run. The editor stays in your browser; connect only to a server you trust.',''],
    remote:['Draw worlds','Choose whether 3D scenes are rendered by this device or the configured Riptide server. Automatic mode chooses for you.','world']
  };
  const settingsActions = {tutorial:['Tutorial','Opens a short tour of the editor.','tour'],keys:['Keyboard shortcuts','Lists shortcuts and lets you give commands your own keys.','keys'],voices:['Voices','Choose or manage the voices that speak dialogue.','film-voice-edit'],sayAll:['Say every line again','Regenerates spoken lines with the configured voices.','film-voice-edit'],connect:['Connect','Tests the address and server credentials before using that server.',''],updates:['Check for updates','Checks the version of Riptide that serves this window.','']};
  const words = v => String(v || '').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[_-]+/g,' ').trim();
  const clean = v => String(v || '').replace(/\s+/g,' ').trim().slice(0,180);
  const cap = v => { const x = words(v); return x ? x[0].toUpperCase()+x.slice(1) : ''; };
  const unique = a => [...new Set(a.filter(Boolean))];
  const textOf = e => clean(e?.textContent);
  const labelFor = e => {
    const associated = [...(e.labels || [])].map(x => textOf(x.querySelector('span:first-child') || x)).find(Boolean);
    const row = e.closest('.ff,.row,.f,.vec,.field,.pfield');
    const p = e.dataset.p || e.dataset.k || e.dataset.color || e.dataset.menu || e.dataset.key;
    const label = row?.querySelector(':scope > label,:scope > span:first-child,:scope > .vh > span:first-child');
    const labelled = (e.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean).map(id => textOf(document.getElementById(id))).join(' ');
    // Never read input values, including names, paths and passwords.
    return clean(e.getAttribute('aria-label') || labelled || associated || textOf(label) || (p && typeof LABEL !== 'undefined' && LABEL[p]) || cap(p) || e.getAttribute('placeholder') || cap(e.id));
  };
  const lookupLayer = id => typeof S === 'undefined' ? null : S.layers.find(l => String(l.id) === String(id));
  const lookupPart = id => {
    if (!id || typeof SceneEd === 'undefined' || !SceneEd.open_) return null;
    if (String(id).startsWith('L:')) return lookupLayer(String(id).slice(2));
    return World.findPart(SceneEd.layer?.p?.objects || [],id)?.P || null;
  };
  const layerHelp = L => ({label: clean(L.name) || cap(L.type), kind:'layer', area:cap(L.type)+' layer', description:'A '+words(L.type)+' layer is an item in the composition. Its properties, timing and animation are editable separately.', steps:['Find it in Layers or select it on the canvas.','Use Design for its appearance and placement; use Animate or the timeline to change it over time.','Start with the related guide, then try it in a separate project.'], guides:unique([layers[L.type],'select-move','keyframes'])});
  const partDetails = {
    box:'A box is a solid primitive with independently editable width, height and depth. It can be rounded or converted to an editable mesh for further modeling.',
    sphere:'A sphere is a round solid primitive. Change its dimensions to create an ellipsoid, or edit the mesh to shape it.',
    cylinder:'A cylinder is a round solid with a flat top and bottom. Size edits change its diameter and height.',
    camera:'A camera determines what the rendered shot sees. Place it, aim it, and use lens and focus to change its framing.',
    light:'A light contributes illumination to the objects around it. Its kind, colour, power and position shape the scene’s lighting.',
    cloth:'Cloth represents a fabric object. Its settings control its shape, material and supported simulation behavior.',
    emitter:'An emitter creates a particle effect. Its emission settings determine where, how often and how particles appear.'
  };
  const partHelp = P => ({label: clean(P.name) || cap(P.type), kind:'object', area:cap(P.type)+' · 3D scene', description:(partDetails[P.type] || 'This is a '+words(P.type)+' object in the 3D scene.')+' Its own Inspector controls are separate from the world settings.', steps:['Select this object in the scene tree or viewport after closing Help.','Use the Inspector to edit its properties. Move, rotate or scale it with the scene handles where available.','Use the related walkthrough to learn this object type in a disposable project.'], guides:unique([parts[P.type], 'scene-editor', '3d-workspace-basics'])});
  function identify(raw, x, y) {
    if (!raw) return {label:'Workspace',kind:'area',area:'Editor',guides:['tour']};
    const button = raw.closest(control);
    const e = button || raw;
    if (typeof cv !== 'undefined' && e === cv) {
      const L = Number.isFinite(x) ? hitLayer(...toCanvas({clientX:x, clientY:y}), true) : null;
      return L ? layerHelp(L) : {label:'Canvas',kind:'area',area:'Composition', description:'This is your frame. Layers stack inside it; use the Inspector to change the composition or a selected layer.', guides:['canvas','select-move','tour']};
    }
    if (typeof SceneEd !== 'undefined' && SceneEd.open_ && e === SceneEd.api.canvas) {
      const id = Number.isFinite(x) ? SceneEd.helpAt(x,y) : null, P = lookupPart(id);
      return P ? (String(id).startsWith('L:') ? layerHelp(P) : partHelp(P)) : {label:'3D viewport',kind:'area',area:'Scene',description:'Look around your scene here. Free view lets you select objects; film view previews the camera. Use the scene tree for hidden or hard-to-pick parts.',guides:['scene-editor','model-views','3d-workspace-basics']};
    }
    if (!button) {
      const layerRow = raw.closest('#layerList .layer,[id="tlc"] .trow[data-id]');
      const L = lookupLayer(layerRow?.dataset.id);
      if (L) return layerHelp(L);
      const row = raw.closest('.sced .tree .row[data-id]'), P = lookupPart(row?.dataset.id);
      if (P) return String(row.dataset.id).startsWith('L:') ? layerHelp(P) : partHelp(P);
    }
    const field = e.matches('input,textarea,select,[contenteditable],[role="slider"]');
    const prop = e.dataset.p || e.dataset.k || e.dataset.color || e.dataset.menu || e.dataset.key;
    const toggle = e.matches('input[type="checkbox"],[role="checkbox"],[role="switch"],.check,.switch');
    const label = (field || prop ? labelFor(e) : '') || clean(e.getAttribute('aria-label') || e.getAttribute('data-tip')?.split(/\s{2,}/)[0] || textOf(button) || e.getAttribute('title') || cap(e.id || e.dataset.cmd || e.dataset.m || e.dataset.act || e.dataset.add || e.dataset.v || e.dataset.tool)) || 'Workspace area';
    const group = e.closest('.prefs [data-g]')?.dataset.g, sa = e.closest('.prefs') && settingsActions[e.dataset.go], setting = settings[group] || sa;
    const settingUpdate = e.closest('.prefs') && e.dataset.u;
    const serverField = e.closest('.prefs') && ({url:'The address of the Riptide server to connect to. Use HTTPS for a remote server when available.',user:'The user name for the configured server, if it requires one.',pass:'The password or token for the configured server. Only enter it for a server you trust; Help never reads the value.'})[e.dataset.s];
    const groupName = e.closest('#props .sec')?.querySelector(':scope > .sech')?.textContent || e.closest('.prefs section')?.querySelector('h4')?.textContent || e.closest('.sced .insp')?.querySelector('.hd')?.textContent;
    const area = clean(setting?.[0] || groupName || (e.closest('.sced') ? '3D scene' : e.closest('#props') ? 'Inspector' : e.closest('#layerList') ? 'Layers' : e.closest('#tlc') ? 'Timeline' : e.closest('.prefs') ? 'Settings' : e.closest('.modal-wrap') ? 'Dialog' : 'Editor'));
    let g = ids[e.id] || (e.dataset.add && layers[e.dataset.add]) || modelKeys[e.dataset.m] || (e.closest('.sced') && sceneActs[e.dataset.act]) || properties[prop];
    if(e.dataset.land==='surfaceimage'||e.dataset.land==='heightmap'||e.dataset.landk==='surface')g='world';
    if (e.dataset.m?.startsWith('add:')) g='model-first';
    if (e.dataset.mv) g='model-views';
    if (e.dataset.mo) g='model-exact';
    if (e.dataset.capture!=null) g='phone-motion';
    if (e.closest('.glib') && e.dataset.g) g=e.dataset.g;
    if (e.closest('.sced') && e.dataset.tool) g='scene-editor';
    if (e.dataset.color && area.toLowerCase()==='style') g='add-shape';
    if (!g && groupName) g=panelGuides[clean(groupName).toLowerCase()];
    if (e.dataset.key != null || e.closest('.dia')) g = 'keyframes';
    if (e.closest('#layerList') && ['lock','vis','solo','fold'].includes(e.dataset.act) || e.dataset.eye) g='stack';
    if (e.closest('.prefs')) g = setting?.[2] || '';
    if (prop === 'size' && e.closest('.sced')) g='model-exact';
    if (prop && /^(pt|emitter)/i.test(prop)) g=e.closest('.sced')?'3d-emitters':'particles';
    if (e.closest('#props') && area.toLowerCase() === 'lens') g='lens';
    let description = setting?.[1] || serverField || (settingUpdate === 'dev' ? 'Follow development builds instead of the stable release. Only choose this if you want to test changes before release.' : settingUpdate === 'check' ? 'Controls whether Riptide checks for updates once a day when opening.' : '');
    if (e.id === 'undo') description='Reverts the last project edit. Redo brings it back.';
    if (e.id === 'redo') description='Reapplies an edit that was undone.';
    if (e.id === 'export') description='Opens export options; choose how to render and save the finished project.';
    if (e.id === 'save') description='Saves the editable .rip project, not a flattened picture or video.';
    if (prop === 'opacity') description='Changes how strongly the layer shows. Zero is invisible and 100% is fully visible.';
    if (prop === 'filmResponse') description='Controls how bright scene values become display colours. Original look keeps Riptide’s earlier curve; Neutral film (AgX) rolls bright highlights off more gradually.';
    if (prop === 'aperture') description='Enter a photographic f-number such as 2.8, 8 or 16. A larger number keeps more of the shot sharp. Zero retains the legacy depth-of-field controls.';
    if (prop === 'dof') description='Controls how strongly objects outside the focus distance blur. Use the focus distance to choose what stays sharp.';
    if (prop === 'exposure' || prop === 'expo') description='Changes the brightness of the scene or layer. Start with a small adjustment and compare shadow and highlight detail.';
    if (prop === 'roughness' || prop === 'rough') description='Changes how spread out specular reflections are. Low roughness is glossy; high roughness looks matte.';
    if(e.dataset.landk==='surface'||e.dataset.land==='surfaceimage')description='Choose an existing picture or import a PNG, JPEG or WebP up to 4096 pixels. The image follows Shaped land’s actual editable geometry and replaces automatic color. Paint tints the picture; choose Automatic color to remove it.';
    if(e.dataset.land==='heightmap')description='Import a grayscale height image. Black is the low elevation and white the high elevation. Original 16-bit PNG samples and Riptide’s physical elevation metadata are preserved; large maps are bounded to 513 samples per side.';
    if (!description) { const tip=clean(e.getAttribute('data-tip') || e.getAttribute('title')); if (tip && tip !== label) description=tip; }
    const isDisabled = e.matches(':disabled,[aria-disabled="true"]');
    const kind = toggle?'toggle':field?'setting':button?'control':'area';
    let steps = toggle ? ['After closing Help, click the setting to turn it on or off.','Look at the change before adjusting other settings.']
      : field && e.matches('input[type="range"],[role="slider"]') ? ['After closing Help, move the slider a little.','Use arrow keys for smaller changes and compare the result.']
      : field && e.matches('select') ? ['After closing Help, open the list to see its options.','Choose the option you need. The editor updates when that choice is applied.']
      : field ? ['Close Help and click the field when you are ready to edit it.','Change only the value you intend to change; use a separate project for practice.']
      : button ? ['Close Help before using this control.','Follow the linked lesson first if you are unsure what clicking it will do.']
      : ['Close Help to return to the editor.','The related lessons cover this part of the workspace.'];
    if (isDisabled) steps.unshift('This control is unavailable in the current editor state. Check its selection or prerequisites first.');
    return {label,kind,area,description,steps,guides:unique([g]),query:unique([label,area]).join(' '),key:prop||e.dataset.cmd||e.dataset.act||e.dataset.m||e.id};
  }
  let shield=null, banner=null, outline=null, focusBefore=null;
  function stop(restore=true) {
    if (!shield) return;
    shield.remove();banner.remove();outline.remove();shield=banner=outline=null;
    document.body.classList.remove('context-help-active');
    if (restore && focusBefore?.isConnected) focusBefore.focus({preventScroll:true});
    focusBefore=null;
  }
  function targetAt(x,y) { return document.elementsFromPoint(x,y).find(el => !el.closest(BLOCK)); }
  function highlight(el) {
    if (!el || !outline) return;
    const hit = el.closest(control) || el.closest('.layer,.sced .tree .row') || el;
    const r = hit.getBoundingClientRect();
    Object.assign(outline.style,{left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px'});
  }
  function explain(el,x,y) {
    const context = identify(el,x,y);
    stop(false);
    Guides.openContext(context);
  }
  function toggle() {
    if (shield) return stop();
    if (typeof Guides === 'undefined') return;
    if (document.pointerLockElement) { if(typeof status==='function')status('Press Esc to leave mouse-look, then use Explain a control.');return; }
    focusBefore=document.activeElement;
    shield=Object.assign(document.createElement('div'),{id:'contextHelpShield'});
    banner=document.createElement('div');banner.id='contextHelpBanner';banner.setAttribute('role','status');banner.innerHTML='<b>Learn about anything</b><span>Click a button, setting or object. Nothing will change.</span><button type="button" aria-label="Cancel Help mode">Cancel <kbd>Esc</kbd></button>';
    outline=Object.assign(document.createElement('div'),{id:'contextHelpOutline'});outline.setAttribute('aria-hidden','true');
    document.body.append(shield,outline,banner);document.body.classList.add('context-help-active');
    // A shield makes even disabled controls and native inputs inspectable. We
    // look through it instead of dispatching events to the element below.

  }
  // Shield's own input never reaches the editor, including document/window
  // capture listeners registered after this file (menu dismissal, eyedropper,
  // gizmos, drawing and drag handles).
  for(const type of ['pointerdown','pointerup','pointermove','mousedown','mouseup','click','dblclick','contextmenu','wheel','touchstart','touchend','touchmove']){
    addEventListener(type,e=>{
      if(!shield)return;
      if(e.target===shield || e.target.closest?.('#contextHelpBanner')){
        // Stop the event before editor listeners; process the equivalent local action.
        if(type==='pointermove')highlight(targetAt(e.clientX,e.clientY));
        if(type==='click'){
          e.preventDefault();e.stopImmediatePropagation();
          if(e.target.closest?.('#contextHelpBanner button'))stop();
          else if(e.target===shield)explain(targetAt(e.clientX,e.clientY),e.clientX,e.clientY);
          return;
        }
        if(type==='wheel'&&e.target===shield){
          let el=targetAt(e.clientX,e.clientY);
          while(el&&el!==document.body){const s=getComputedStyle(el);if(/(auto|scroll)/.test(s.overflowY+' '+s.overflowX)&&(el.scrollHeight>el.clientHeight||el.scrollWidth>el.clientWidth)){el.scrollBy(e.deltaX,e.deltaY);break;}el=el.parentElement;}
        }
        // pointerdown needs to remain uncancelled for touch/pointer click synthesis.
        if(['pointerdown','wheel','contextmenu','dblclick'].includes(type))e.preventDefault();
        e.stopImmediatePropagation();return;
      }
      if(type!=='wheel')e.preventDefault();e.stopImmediatePropagation();
    },{capture:true,passive:false});
  }
  addEventListener('keydown',e=>{
    let isHelp=false;
    try {isHelp=BINDINGS.get(comboOf(e))?.label===ACTION;}catch{}
    // When a shortcut is being assigned, let the assignment dialog receive it.
    if(isHelp&&!document.querySelector('.cheat')){e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)toggle();return;}
    if(shield){
      if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();stop();return;}
      if(e.key==='Tab'){return;} // for keyboard-only inspection, focus a control
      if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopImmediatePropagation();const el=document.activeElement;if(el?.closest('#contextHelpBanner'))stop();else explain(el);return;}
      e.preventDefault();e.stopImmediatePropagation();
    } else if(e.key==='Escape'&&document.querySelector('.glibwrap.context-guide')) {
      e.preventDefault();e.stopImmediatePropagation();Guides.close();
    }
  },true);
  addEventListener('blur',()=>stop(false));
  return {toggle,stop,identify,get active(){return !!shield;}};
})();
