(()=>{
  if(window.__SAFI_ASSISTANT_V370__)return;window.__SAFI_ASSISTANT_V370__=true;
  const S=globalThis.SafiShared;if(!S){console.error('[Safi] shared.js did not load; assistant stopped for safety.');return;}
  const FIELDS={
    fullName:'full name|applicant name|candidate name|name|আবেদনকারীর নাম|প্রার্থীর নাম|পূর্ণ নাম|নাম',dateOfBirth:'date of birth|birth date|dob|জন্ম তারিখ|জন্মতারিখ',sex:'gender|sex|লিঙ্গ',religion:'religion|religious affiliation|ধর্ম',maritalStatus:'marital status|marital|বৈবাহিক অবস্থা',bloodGroup:'blood group|blood type|রক্তের গ্রুপ',quota:'quota|freedom fighter quota|tribal quota|disability quota|কোটা',sscResultType:'ssc result type|ssc result',hscResultType:'hsc result type|hsc result',quotaCategory:'quota category',quotaDetail:'quota detail',height:'height|উচ্চতা',weight:'weight|ওজন',chest:'chest measurement|chest|বুকের মাপ|বুক',nationality:'nationality|citizenship|জাতীয়তা|জাতীয়তা',nid:'national id|national identification|nid|এনআইডি|জাতীয় পরিচয়পত্র|জাতীয় পরিচয়পত্র',birthRegistration:'birth registration|birth certificate|জন্ম নিবন্ধন|জন্মনিবন্ধন',mobile:'mobile number|mobile|phone number|phone|contact number|মোবাইল নম্বর|মোবাইল|ফোন নম্বর|ফোন',email:'email address|email|e-mail|ইমেইল',holding:'holding number|holding|house number|house no|হোল্ডিং নম্বর|হোল্ডিং|বাসা নম্বর',village:'village road|village|road|গ্রাম|রাস্তা',post:'post office|postoffice|পোস্ট অফিস|ডাকঘর',postalCode:'postal code|post code|postcode|zip code|পোস্ট কোড|ডাক কোড',district:'district|জেলা',upazila:'upazila|upazilla|thana|sub district|উপজেলা|থানা',union:'union parishad|union|ইউনিয়ন|ইউনিয়ন',ward:'ward number|ward no|ward|ওয়ার্ড|ওয়ার্ড',presentAddress:'present address|current address|বর্তমান ঠিকানা',permanentAddress:'permanent address|স্থায়ী ঠিকানা|স্থায়ী ঠিকানা',fatherName:"father's name|father name|care of|careof|c o|পিতার নাম|পিতা|যত্নে",fatherMobile:'father mobile|father phone|পিতার মোবাইল|পিতার ফোন',fatherOccupation:"father's occupation|father occupation|পিতার পেশা",fatherNid:"father's nid|father nid|পিতার এনআইডি|পিতার জাতীয় পরিচয়পত্র",fatherDob:"father's dob|father dob|পিতার জন্ম তারিখ",motherName:"mother's name|mother name|মাতার নাম|মাতা",motherMobile:'mother mobile|mother phone|মাতার মোবাইল|মাতার ফোন',motherOccupation:"mother's occupation|mother occupation|মাতার পেশা",motherNid:"mother's nid|mother nid|মাতার এনআইডি|মাতার জাতীয় পরিচয়পত্র",motherDob:"mother's dob|mother dob|মাতার জন্ম তারিখ",jscGpa:'jsc gpa|জেএসসি gpa',jscYear:'jsc year|জেএসসি সাল',jscRoll:'jsc roll|জেএসসি রোল',jscRegistration:'jsc registration|জেএসসি রেজিস্ট্রেশন',jscInstitution:'jsc institution|jsc school|জেএসসি প্রতিষ্ঠান',jscBoard:'jsc board|জেএসসি বোর্ড',sscGpa:'ssc gpa|ssc result|এসএসসি gpa|এসএসসি ফলাফল',sscYear:'ssc year|এসএসসি সাল',sscRoll:'ssc roll|এসএসসি রোল',sscRegistration:'ssc registration|এসএসসি রেজিস্ট্রেশন',sscInstitution:'ssc institution|ssc school|এসএসসি প্রতিষ্ঠান',sscBoard:'ssc board|এসএসসি বোর্ড',sscGroup:'ssc group|ssc stream|এসএসসি গ্রুপ',hscGpa:'hsc gpa|hsc result|এইচএসসি gpa|এইচএসসি ফলাফল',hscYear:'hsc year|এইচএসসি সাল',hscRoll:'hsc roll|এইচএসসি রোল',hscRegistration:'hsc registration|hsc reg|এইচএসসি রেজিস্ট্রেশন',hscInstitution:'hsc institution|hsc college|এইচএসসি প্রতিষ্ঠান',hscBoard:'hsc board|এইচএসসি বোর্ড',hscGroup:'hsc group|hsc stream|এইচএসসি গ্রুপ',college:'college|educational institution|কলেজ|শিক্ষাপ্রতিষ্ঠান',honoursSubject:'honours subject|honors subject|honours department|subject|অনার্স বিষয়|অনার্স বিষয়|অনার্স বিভাগ',honoursSession:'honours session|honors session|অনার্স সেশন',honoursRoll:'honours roll|honors roll|অনার্স রোল',honoursRegistration:'honours registration|honors registration|অনার্স রেজিস্ট্রেশন',honoursStatus:'honours status|honors status|currently studying|অনার্স অবস্থা|অধ্যয়নরত|অধ্যয়নরত',birthRegDate:'birth registration date|registration date|জন্ম নিবন্ধনের তারিখ',birthIssuanceDate:'issuance date|issue date|ইস্যুর তারিখ',birthInWords:'date of birth in words|birth date in words|জন্মতারিখ কথায়|জন্মতারিখ কথায়',birthIssuingOffice:'issuing office|issuing authority|ইস্যুকারী অফিস',age:'age|age in years|বয়স'};
  const LABELS={};Object.keys(FIELDS).forEach(key=>LABELS[key]=key.replace(/([A-Z])/g,' $1').replace(/^./,x=>x.toUpperCase()));Object.assign(LABELS,{jscExamination:'JSC Examination',sscExamination:'SSC Examination',hscExamination:'HSC Examination'});
  const aliases=Object.fromEntries(Object.entries(FIELDS).map(([key,raw])=>[key,raw.split('|').map(normalize)]));
  const NUMERIC_KEYS=new Set(['dateOfBirth','height','weight','chest','nid','birthRegistration','mobile','holding','postalCode','ward','fatherMobile','fatherNid','fatherDob','motherMobile','motherNid','motherDob','jscGpa','jscYear','jscRoll','jscRegistration','sscGpa','sscYear','sscRoll','sscRegistration','hscGpa','hscYear','hscRoll','hscRegistration','honoursRoll','honoursRegistration','birthRegDate','birthIssuanceDate','age']);
  function normalize(value){return String(value||'').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9\u0980-\u09ff]+/g,' ').trim();}
  function toAsciiDigits(value){return String(value||'').replace(/[০-৯]/g,digit=>'0123456789'['০১২৩৪৫৬৭৮৯'.indexOf(digit)]);}
  function has(text,token){const n=normalize(text),t=normalize(token);return t&&new RegExp(`(?:^|\\s)${t.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}(?:$|\\s)`).test(n);}
  function text(el,max=220){const value=String(el?.innerText||el?.textContent||'').replace(/\s+/g,' ').trim();return value.length>max?value.slice(0,max):value;}
  function previousText(el){for(let node=el?.previousSibling;node;node=node.previousSibling)if(node.nodeType===Node.TEXT_NODE&&node.textContent.trim())return node.textContent.trim();return '';}
  function tableRowLabel(cells,index){for(const raw of Array.from(cells||[]).slice(0,index)){const value=String(raw||'').replace(/\s+/g,' ').trim();if(value&&!/^[\s:|–—-]+$/.test(value))return value;}return '';}
  function cellTextWithoutControls(cell){const copy=cell?.cloneNode(true);copy?.querySelectorAll('input,textarea,select,[contenteditable="true"]').forEach(node=>node.remove());return text(copy);}
  function rowLabel(el){const cell=el.closest?.('td,th'),row=cell?.closest('tr');if(!cell||!row)return '';const cells=Array.from(row.children).filter(node=>/^(TD|TH)$/.test(node.tagName));return tableRowLabel(cells.map(cellTextWithoutControls),cells.indexOf(cell));}
  function visualTextNear(el){const rect=el.getBoundingClientRect?.();if(!rect||!rect.width)return[];const found=[];for(const node of document.querySelectorAll('td,th,label,legend,span,b,strong,p')){if(node===el||node.contains(el)||el.contains(node))continue;const value=node.matches('td,th')?cellTextWithoutControls(node):text(node);if(!value||value.length>120)continue;const box=node.getBoundingClientRect();if(!box.width||!box.height)continue;const sameLine=Math.abs((box.top+box.bottom)/2-(rect.top+rect.bottom)/2)<=Math.max(16,rect.height);const isLeft=box.right<=rect.left+24&&box.left>=rect.left-460;if(sameLine&&isLeft)found.push({value,distance:Math.max(0,rect.left-box.right)});}return found.sort((a,b)=>a.distance-b.distance).map(item=>item.value).filter((value,index,all)=>all.indexOf(value)===index).slice(0,4);}
  function visualSectionContexts(el){const rect=el.getBoundingClientRect?.();if(!rect)return[];const scopes=[el.closest?.('table,fieldset,form'),el.closest?.('form'),document.body].filter((node,index,all)=>node&&all.indexOf(node)===index),found=[];for(const scope of scopes)for(const node of scope.querySelectorAll('legend,h1,h2,h3,h4,caption,b,strong,td,th,.section-title,.card-title,.heading')){if(node.contains(el))continue;const value=node.matches('td,th')?cellTextWithoutControls(node):text(node);if(!value||value.length>120)continue;const isEducationHeading=Boolean(education(value));if(node.matches('td,th')&&!isEducationHeading)continue;const box=node.getBoundingClientRect(),above=box.bottom<=rect.top+12,nearby=rect.top-box.bottom<650,overlapsColumn=box.left<=rect.left+24&&box.right>=rect.left-24;if(above&&nearby&&overlapsColumn)found.push({value,distance:Math.max(0,rect.top-box.bottom)});}return found.sort((a,b)=>a.distance-b.distance).map(item=>item.value).filter((value,index,all)=>all.indexOf(value)===index).slice(0,6);}
  function labelsFor(el){const out=[];const push=(value,weight)=>{value=String(value||'').replace(/\s+/g,' ').trim();if(value&&value.length<240)out.push({value,weight});};if(el.labels)Array.from(el.labels).forEach(x=>push(text(x),32));const id=el.id;if(id)document.querySelectorAll(`label[for="${CSS.escape(id)}"]`).forEach(x=>push(text(x),34));const labelled=el.getAttribute('aria-labelledby');if(labelled)labelled.split(/\s+/).forEach(id=>push(text(document.getElementById(id)),34));const row=rowLabel(el);if(row)push(row,31);visualTextNear(el).forEach(value=>push(value,20));const local=previousText(el);if(local)push(local,18);const sibling=el.previousElementSibling;if(sibling?.matches('label,legend,th,.label,.form-label'))push(text(sibling),22);
    // Legacy table forms often put a radio option label (e.g. "Male") or
    // a sub-label (Day/Month/Year) on the input itself, while the actual
    // field name is in the first cell of the same row.
    const groupRow=el.closest?.('tr');
    if(groupRow){
      const cells=Array.from(groupRow.children).filter(node=>/^(TD|TH)$/.test(node.tagName));
      const ownCell=el.closest('td,th');
      const ownIndex=cells.indexOf(ownCell);
      const lead=ownIndex>0?cells.slice(0,ownIndex).map(cellTextWithoutControls).find(value=>value&&!/^[\s:|–—-]+$/.test(value)):'';
      if(lead){
        const sub=String(el.name||el.id||el.getAttribute('aria-label')||el.previousElementSibling?.textContent||'').replace(/[_-]+/g,' ');
        const suffix=/day|দিন/i.test(sub)?' Day':/month|মাস/i.test(sub)?' Month':/year|সাল|বছর/i.test(sub)?' Year':'';
        push(`${lead}${suffix}`,46);
      }
      if(el.type==='radio'){
        const rowCopy=cellTextWithoutControls(ownCell);
        const options=Array.from(ownCell?.querySelectorAll('label')||[]).map(label=>text(label)).join(' ');
        if(lead && (options || rowCopy))push(lead,48);
      }
    }
    if(el.type==='radio'){
      // Radio groups in div/li/fieldset layouts: the caption is the container text left after removing the option controls and labels.
      const box=el.closest('fieldset,li,p,div,td');
      if(box){const copy=box.cloneNode(true);copy.querySelectorAll('input,select,textarea,label,legend,button').forEach(node=>node.remove());const caption=text(copy,60);const own=radioText(el);const legend=box.matches('fieldset')?text(box.querySelector('legend'),60):'';if(legend)push(legend,41);if(caption&&caption.length<=40&&!has(caption,own))push(caption,40);}
    }
    for(const name of ['aria-label','placeholder','name','id','title'])if(el.getAttribute(name))push(el.getAttribute(name),8);return out.sort((a,b)=>b.weight-a.weight).map(x=>x.value).filter((x,i,all)=>all.indexOf(x)===i).slice(0,10);}
  function contextsFor(el){const out=[];visualSectionContexts(el).forEach(value=>out.push(value));let node=el.parentElement;for(let i=0;i<6&&node;i++,node=node.parentElement){const heading=node.querySelector?.(':scope > legend,:scope > h1,:scope > h2,:scope > h3,:scope > h4,:scope > caption,:scope > b,:scope > strong,.section-title,.card-title,.heading');if(heading)out.push(text(heading));const previous=node.previousElementSibling;if(previous?.matches('legend,h1,h2,h3,h4,caption,b,strong,.section-title,.card-title,.heading'))out.push(text(previous));}return [...new Set(out)].slice(0,8);}
  function owner(text){const n=normalize(text),father=has(n,'father')||has(n,'পিতা')||has(n,'পিতার'),mother=has(n,'mother')||has(n,'মাতা')||has(n,'মাতার'),applicant=has(n,'applicant')||has(n,'candidate')||has(n,'নিজের')||has(n,'আবেদনকারী');const owners=[father?'father':null,mother?'mother':null,applicant?'applicant':null].filter(Boolean);return owners.length===1?owners[0]:null;}
  function educationLevels(text){const n=normalize(text),levels=[];if(has(n,'jsc')||/\bj\s+j\s+c\b/.test(n)||has(n,'জেএসসি'))levels.push('jsc');if(has(n,'ssc')||/\bs\s+s\s+c\b/.test(n)||has(n,'এসএসসি'))levels.push('ssc');if(has(n,'hsc')||/\bh\s+s\s+c\b/.test(n)||has(n,'এইচএসসি'))levels.push('hsc');if(has(n,'honours')||has(n,'honors')||has(n,'অনার্স'))levels.push('honours');return [...new Set(levels)];}
  function education(text){const levels=educationLevels(text);return levels.length===1?levels[0]:null;}
  function prop(label){if(has(label,'national id')||has(label,'nid')||has(label,'এনআইডি')||has(label,'জাতীয় পরিচয়পত্র'))return'nid';if(has(label,'mobile')||has(label,'phone')||has(label,'মোবাইল')||has(label,'ফোন'))return'mobile';if(has(label,'occupation')||has(label,'profession')||has(label,'পেশা'))return'Occupation';if(has(label,'date of birth')||has(label,'dob')||has(label,'জন্ম তারিখ'))return'Dob';if(has(label,'name')||has(label,'নাম'))return'Name';return null;}
  function educationProp(label){for(const [word,suffix] of [['registration','Registration'],['reg','Registration'],['roll','Roll'],['gpa','Gpa'],['result','Gpa'],['year','Year'],['board','Board'],['group','Group'],['institution','Institution'],['college','Institution'],['subject','Subject'],['department','Subject'],['session','Session'],['status','Status']])if(has(label,word))return suffix;return null;}

  // Exact mappings for the uploaded Bangladesh Police / Teletalk form.
  // These selectors are deliberately scoped to this form's real name/id values.
  const POLICE_FIELDS={
    name:'fullName', fathername:'fatherName', mothername:'motherName',
    b_day:'dateOfBirth', b_month:'dateOfBirth', b_year:'dateOfBirth',
    sex:'sex', sex_01:'sex', sex_02:'sex',
    religion:'religion', blood:'bloodGroup', quota:'quota',
    h_feet:'height', h_inches:'height', weight:'weight',
    cn_inches:'chest', ce_inches:'chest', nationality:'nationality',
    brn:'birthRegistration', br_no:'birthRegistration',
    nid:'nid', nid_no:'nid', mstatus:'maritalStatus',
    present_care:'fatherName', present_vill:'village',
    menu_one:'district', menu_one_list:'upazila', ops1:'upazila',
    present_post:'post', present_pcode:'postalCode',
    permanent_care:'fatherName', permanent_vill:'permanentAddress',
    menu_two:'district', menu_two_list:'upazila', ops2:'upazila',
    permanent_post:'post', permanent_pcode:'postalCode',
    mobileno:'mobile', confirmmobile:'mobile',
    exam1:'sscExamination', institute1:'sscBoard', roll1:'sscRoll', reg1:'sscRegistration',
    result1:'sscResultType', result_gpa1:'sscGpa', subject1:'sscGroup', year1:'sscYear',
    exam2:'hscExamination', institute2:'hscBoard', roll2:'hscRoll', reg2:'hscRegistration',
    result2:'hscResultType', result_gpa2:'hscGpa', subject2:'hscGroup', year2:'hscYear',
    skill_type:'college', other_skill:'college', particulars:'college',
    name_ff:'fatherName', father_ff:'fatherName', menu_ff:'quotaCategory', menu_ff_list:'quotaDetail',
    pw_rank:'fatherOccupation', bpno:'fatherNid', pw_status:'fatherOccupation', pw_relation:'fatherName'
  };
  // Exact field map for the uploaded CID/Teletalk application.php form.
  // The form is identified by its actual id="applicationForm"; this adapter
  // prevents generic label matching from crossing parent/applicant identities.
  const CID_FIELDS={
    name:'fullName', name_bn:'fullName', father:'fatherName', father_bn:'fatherName',
    mother:'motherName', mother_bn:'motherName', dob:'dateOfBirth',
    nationality:'nationality', religion:'religion', gender:'sex',
    nid:'nid', nid_no:'nid', breg:'birthRegistration', breg_no:'birthRegistration',
    passport:'passportStatus', passport_no:'passportNumber', marital_status:'maritalStatus',
    mobile:'mobile', confirm_mobile:'mobile', email:'email', quota:'quota', dep_status:'departmentalStatus',
    'other_exp[0][value]':'computerSkills', 'other_exp[1][value]':'typingSpeed20BothLanguages',
    present_careof:'fatherName', present_village:'village', present_district:'district',
    present_upazila:'upazila', present_post:'post', present_postcode:'postalCode',
    permanent_careof:'fatherName', permanent_village:'village', permanent_district:'district',
    permanent_upazila:'upazila', permanent_post:'post', permanent_postcode:'postalCode',
    ssc_exam:'sscExamination', ssc_roll:'sscRoll', ssc_group:'sscGroup',
    ssc_board:'sscBoard', ssc_result_type:'sscResultType', ssc_result:'sscGpa', ssc_year:'sscYear',
    hsc_exam:'hscExamination', hsc_roll:'hscRoll', hsc_group:'hscGroup',
    hsc_board:'hscBoard', hsc_result_type:'hscResultType', hsc_result:'hscGpa', hsc_year:'hscYear'
  };
  function exactPoliceKey(el){
    const form=el.closest?.('form');
    if(!form)return null;
    const name=String(el.name||'').trim(),id=String(el.id||'').trim();
    if(form.id==='applicationForm'){
      const cidKey=CID_FIELDS[name]||CID_FIELDS[id];
      if(!cidKey)return null;
      // Parent Bengali names deliberately use their own profile's Bengali value.
      if(name==='name_bn')return 'fullName';
      if(name==='father_bn')return 'fatherName';
      if(name==='mother_bn')return 'motherName';
      return cidKey;
    }
    if(form.id!=='app_form' && form.name!=='app_form')return null;
    const key=POLICE_FIELDS[name]||POLICE_FIELDS[id];
    if(!key)return null;
    if(name==='sex'||id==='sex_01'||id==='sex_02')return 'sex';
    if(name==='result1')return 'sscResultType';
    if(name==='result2')return 'hscResultType';
    if(name==='result_gpa1')return 'sscGpa';
    if(name==='result_gpa2')return 'hscGpa';
    if(name==='subject1')return 'sscGroup';
    if(name==='subject2')return 'hscGroup';
    if(name==='menu_ff')return 'quotaCategory';
    if(name==='menu_ff_list')return 'quotaDetail';
    // Disambiguate duplicate fields that have different semantics.
    if(name==='br_no'||id==='xplod_nid'&&has(rowLabel(el),'birth registration'))return 'birthRegistration';
    if(name==='nid_no'||(id==='xplod_nid'&&has(rowLabel(el),'national id')))return 'nid';
    if(name==='confirmmobile')return 'mobile';
    if(name==='menu_two'||name==='menu_two_list'||name==='ops2'||name==='permanent_post'||name==='permanent_pcode')return ({menu_two:'district',menu_two_list:'upazila',ops2:'upazila',permanent_post:'post',permanent_pcode:'postalCode'})[name];
    if(name==='menu_one'||name==='menu_one_list'||name==='ops1'||name==='present_post'||name==='present_pcode')return ({menu_one:'district',menu_one_list:'upazila',ops1:'upazila',present_post:'post',present_pcode:'postalCode'})[name];
    return key;
  }
  function cidValue(el,key,labels){
    const name=String(el.name||el.id||'');
    const profile=state.profile;
    const raw=/_bn$/.test(name)?String(profile?.[key]?.bn??''):savedValue(profile,key,labels);
    if(key==='passportStatus'){
      const value=normalize(raw);
      if(['yes','y','হ্যাঁ'].includes(value))return 'Yes';
      if(['no','n','না'].includes(value))return 'No';
      if(digits(savedValue(profile,'passportNumber',[])).length>=6)return 'Yes';
      return '';
    }
    if(key==='departmentalStatus'||key==='computerSkills'||key==='typingSpeed20BothLanguages'||key==='quota')return raw;
    if(key==='nid'&&name==='nid'){
      const value=digits(savedValue(profile,'nid',[]));
      return value.length===10||value.length===13||value.length===17?'1':'';
    }
    if(key==='birthRegistration'&&name==='breg'){
      const value=digits(savedValue(profile,'birthRegistration',[]));
      return value.length===17?'1':'';
    }
    if(key==='maritalStatus'){
      const value=normalize(raw);
      if(['single','unmarried','অবিবাহিত'].includes(value))return 'Single';
      if(['married','বিবাহিত'].includes(value))return 'Married';
      if(value==='other')return 'Other';
      return '';
    }
    if(key==='sex'){
      const value=normalize(raw);
      if(['male','m','পুরুষ'].includes(value))return 'Male';
      if(['female','f','নারী','মহিলা'].includes(value))return 'Female';
      if(value==='third gender')return 'Third Gender';
      return '';
    }
    if(key==='religion'){
      const value=normalize(raw);
      return ({islam:'Islam',muslim:'Islam',hinduism:'Hinduism',hindu:'Hinduism',christianity:'Christianity',christian:'Christianity',buddhism:'Buddhism',buddhist:'Buddhism',other:'Other'})[value]||raw;
    }
    if(key==='sscExamination')return raw||'S.S.C';
    if(key==='hscExamination')return raw||'H.S.C';
    if(key==='sscBoard'||key==='hscBoard'){
      const value=normalize(raw);
      const boards={dhaka:'Dhaka',rajshahi:'Rajshahi',cumilla:'Cumilla',comilla:'Cumilla',jessore:'Jessore',jashore:'Jashore',chattogram:'Chattogram',chittagong:'Chattogram',barishal:'Barishal',barisal:'Barisal',sylhet:'Sylhet',dinajpur:'Dinajpur',mymensingh:'Mymensingh',madrasah:'Madrasah',technical:'Technical'};
      for(const [k,v] of Object.entries(boards))if(value.includes(k))return v;
      return raw.replace(/\s*education\s*board$/i,'').trim();
    }
    if(key==='sscResultType'||key==='hscResultType'){
      const gpa=String(savedValue(profile,key==='sscResultType'?'sscGpa':'hscGpa',[])||'').trim();
      if(!gpa)return '';
      return 'GPA(out of 5)';
    }
    if(key==='sscGroup'||key==='hscGroup'||['district','upazila','village'].includes(key))return raw;
    return raw;
  }
  function policeValue(el,key,labels){
    const profile=state.profile;
    const raw=savedValue(profile,key,labels);
    if(key==='dateOfBirth' && ['b_day','b_month','b_year'].includes(el.name||el.id)){
      const ascii=toAsciiDigits(raw),parts=ascii.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);
      if(!parts)return '';
      return ({b_day:parts[1].padStart(2,'0'),b_month:parts[2].padStart(2,'0'),b_year:parts[3]})[el.name||el.id]||'';
    }
    if(key==='sex'){
      const value=normalize(raw);
      if(/^(female|f|নারী|মহিলা)$/.test(value))return '2';
      if(/^(male|m|পুরুষ)$/.test(value))return '1';
      return '';
    }
    if(key==='maritalStatus' && ['mstatus'].includes(el.name||el.id)){
      const value=normalize(raw);
      if(['married','বিবাহিত'].includes(value))return '1';
      if(['single','unmarried','অবিবাহিত'].includes(value))return '2';
      return '';
    }
    if(key==='sscResultType'||key==='hscResultType'){
      const gpa=String(savedValue(profile,key==='sscResultType'?'sscGpa':'hscGpa',labels)||'').trim();
      return gpa ? '5' : '';
    }
    if(key==='quota')return raw;
    if(key==='quotaCategory'||key==='quotaDetail')return '';
    if(key==='religion'){
      const value=normalize(raw);
      return ({islam:'Islam',muslim:'Islam',hinduism:'Hinduism',hindu:'Hinduism',christianity:'Christianity',christian:'Christianity',buddhism:'Buddhism',buddhist:'Buddhism'})[value]||raw;
    }
    if(key==='bloodGroup')return String(raw||'').replace(/\s/g,'').toUpperCase();
    if(key==='nationality')return raw;
    if(key==='birthRegistration' && (el.name==='brn'||el.type==='radio')){
      const value=digits(savedValue(profile,'birthRegistration',[]));
      return value.length===17?'1':'2';
    }
    if(key==='nid' && el.name==='nid'){
      const value=digits(savedValue(profile,'nid',[]));
      return value.length===10||value.length===13||value.length===17?'1':'2';
    }
    if(key==='maritalStatus' && el.name==='s_name')return '';
    if(key==='height'){
      const hNums=toAsciiDigits(raw).match(/\d+(?:\.\d+)?/g)||[];
      if(el.name==='h_feet')return hNums[0]||'';
      if(el.name==='h_inches')return hNums[1]||'';
    }
    if(key==='weight')return (toAsciiDigits(raw).match(/\d+(?:\.\d+)?/)||[])[0]||'';
    if(key==='village' && (el.name==='present_vill'||el.name==='permanent_vill'))return raw;
    if(key==='chest'){
      const cNums=toAsciiDigits(raw).match(/\d+(?:\.\d+)?/g)||[];
      if(el.name==='cn_inches')return cNums[0]||'';
      if(el.name==='ce_inches')return cNums[1]||'';
      return raw;
    }
    if(['district','upazila','post','postalCode'].includes(key)){
      // Dependent Thana options are loaded asynchronously; never guess their IDs.
      if(['menu_one_list','menu_two_list','ops1','ops2'].includes(el.name))return '';
    }
    if(key==='permanentAddress')return savedValue(profile,'village',labels)||raw;
    if(key==='sscExamination')return raw;
    if(key==='sscBoard'||key==='hscBoard')return raw;
    if(key==='sscGpa'||key==='hscGpa')return raw;
    return raw;
  }

  function match(labels,contexts=[]){const joined=labels.join(' | '),primary=labels[0]||'',contextText=contexts.join(' | '),all=`${joined} | ${contextText}`;const labelOwner=owner(primary),contextOwner=owner(contextText);if(labelOwner&&contextOwner&&labelOwner!==contextOwner)return null;const who=labelOwner||contextOwner;const levels=educationLevels(`${primary} | ${contextText}`),level=levels.length===1?levels[0]:null;if(levels.length>1)return null;if(level){for(const label of labels.slice(0,1)){if(has(label,'examination'))return{key:`${level}Examination`,score:170};const property=educationProp(label);if(!property)continue;const key=level==='honours'?(property==='Institution'?'college':`honours${property}`):(property==='Subject'||property==='Session'||property==='Status'?null:`${level}${property}`);if(key&&aliases[key])return{key,score:170};}return null;}
    const group=normalize(joined);if((has(group,'height')||has(group,'উচ্চতা'))&&(has(group,'feet')||has(group,'inches')||has(group,'ফুট')||has(group,'ইঞ্চি')))return{key:'height',score:170};if((has(group,'weight')||has(group,'ওজন'))&&(has(group,'kg')||has(group,'কেজি')))return{key:'weight',score:170};if((has(group,'chest')||has(group,'বুক'))&&(has(group,'normal')||has(group,'expanded')||has(group,'স্বাভাবিক')||has(group,'প্রসারিত')))return{key:'chest',score:170};
    for(const label of labels.slice(0,1)){if(has(label,'birth registration')||has(label,'birth certificate')||has(label,'জন্ম নিবন্ধন'))return{key:'birthRegistration',score:165};const property=prop(label);if(!property)continue;if(property==='Name')return{key:who==='father'||who==='mother'?`${who}Name`:'fullName',score:165};if(property==='mobile')return{key:who==='father'||who==='mother'?`${who}Mobile`:'mobile',score:165};if(property==='nid')return{key:who==='father'||who==='mother'?`${who}Nid`:'nid',score:165};if(property==='Occupation'&&(who==='father'||who==='mother'))return{key:`${who}Occupation`,score:165};if(property==='Dob')return{key:who==='father'||who==='mother'?`${who}Dob`:'dateOfBirth',score:165};}
    let best=null,tie=false;const qualifiedSingles=new Set(['district','upazila','upazilla','thana','union','ward','nationality','email','mobile','holding','height','weight','chest','gender','sex']);for(const [key,items] of Object.entries(aliases))for(const [labelIndex,label] of labels.slice(0,1).entries()){const n=normalize(label),evidence=Math.max(0,(labels.length-labelIndex)*20);for(const alias of items){let score=0;if(n===alias)score=155;else if(alias.split(' ').length>1&&alias.split(' ').every(word=>has(n,word)))score=145;else if(qualifiedSingles.has(alias)&&has(n,alias))score=135;if(score){score+=evidence;if(!best||score>best.score){best={key,score};tie=false;}else if(best.score===score&&best.key!==key)tie=true;}}}return tie?null:best;}
  function autocompleteMatch(el){const token=String(el.getAttribute?.('autocomplete')||'').toLowerCase().split(/\s+/).pop();const key=({name:'fullName',email:'email',tel:'mobile','tel-national':'mobile',bday:'dateOfBirth','postal-code':'postalCode',sex:'sex'})[token];return key?{key,score:120}:null;}
  function compatible(el,key){const type=(el.type||'text').toLowerCase();if(['hidden','password','file','checkbox','submit','button','reset'].includes(type))return false;if(type==='radio')return ['sex','birthRegistration','nid','maritalStatus','passportStatus','religion','bloodGroup'].includes(key);if(type==='email')return key==='email';if(type==='tel')return ['mobile','fatherMobile','motherMobile'].includes(key);if(['date','month'].includes(type))return ['dateOfBirth','fatherDob','motherDob','birthRegDate','birthIssuanceDate'].includes(key);return true;}
  function precedingInlineCaption(el){
    // In legacy forms, captions such as "Month" and "Year" are plain text
    // nodes immediately before each select, all inside one table cell.
    let node=el;
    for(let depth=0;node&&depth<5;depth++){
      for(let sibling=node.previousSibling;sibling;sibling=sibling.previousSibling){
        if(sibling.nodeType===Node.TEXT_NODE){
          const value=String(sibling.textContent||'').replace(/\s+/g,' ').trim();
          if(value && /[A-Za-z\u0980-\u09ff]/.test(value))return value.slice(-70);
        } else if(sibling.nodeType===Node.ELEMENT_NODE){
          if(sibling.matches?.('label,span,b,strong,small')){const value=text(sibling,70);if(value)return value;}
          if(sibling.matches?.('input,select,textarea'))continue;
          const value=text(sibling,70);
          if(value && /^(?:day|month|year|দিন|মাস|সাল|বছর)$/i.test(value))return value;
        }
      }
      const parent=node.parentElement;
      if(!parent||parent.matches('tr,table,form'))break;
      node=parent;
    }
    return '';
  }
  function hintFor(el){
    const row=rowLabel(el),ownCell=el.closest?.('td,th'),caption=precedingInlineCaption(el);
    const local=[caption,el.name,el.id,el.getAttribute('aria-label'),el.placeholder,previousText(el),ownCell?cellTextWithoutControls(ownCell):''].filter(Boolean).join(' ');
    return `${local} ${row}`;
  }
  function compositeValue(key,hint,value){const raw=String(value||'').trim(),ascii=toAsciiDigits(raw),numbers=ascii.match(/\d+(?:\.\d+)?/g)||[];if(key==='dateOfBirth'){const date=ascii.match(/^(\d{1,2})\s*[/.\-]\s*(\d{1,2})\s*[/.\-]\s*(\d{4})$/);if(date){if(has(hint,'day')||has(hint,'দিন'))return date[1];if(has(hint,'month')||has(hint,'মাস'))return date[2];if(has(hint,'year')||has(hint,'সাল')||has(hint,'বছর'))return date[3];}}if(key==='height'&&numbers.length>1){if(has(hint,'feet')||has(hint,'foot')||has(hint,'ফুট'))return numbers[0];if(has(hint,'inches')||has(hint,'inch')||has(hint,'ইঞ্চি'))return numbers[1];}if(key==='weight'&&numbers[0]&&(has(hint,'weight')||has(hint,'kg')||has(hint,'ওজন')))return numbers[0];if(key==='chest'&&numbers.length>1){if(has(hint,'normal')||has(hint,'স্বাভাবিক'))return numbers[0];if(has(hint,'expanded')||has(hint,'প্রসারিত'))return numbers[1];}return raw;}
  let lastSelectFuzzy=false;
  function levenshtein(a,b){const row=Array.from({length:b.length+1},(_,i)=>i);for(let i=1;i<=a.length;i++){let prev=row[0];row[0]=i;for(let j=1;j<=b.length;j++){const tmp=row[j];row[j]=Math.min(row[j]+1,row[j-1]+1,prev+(a[i-1]===b[j-1]?0:1));prev=tmp;}}return row[b.length];}
  // Conservative: only a clearly closest option (>=84% similar, 8 points ahead of the runner-up) is accepted.
  function fuzzyPick(candidates,wanted,canonical){
    if(wanted.length<4||/^\d/.test(wanted))return null;
    const scored=candidates.map(item=>{let best=0;for(const c of [canonical(item.option.textContent),canonical(item.option.value)]){if(!c||c.length<3)continue;const sim=(c.startsWith(wanted+' ')||wanted.startsWith(c+' '))?0.95:1-levenshtein(c,wanted)/Math.max(c.length,wanted.length);best=Math.max(best,sim);}return {item,best};}).sort((a,b)=>b.best-a.best);
    if(!scored.length||scored[0].best<0.84)return null;
    if(scored[1]&&scored[0].best-scored[1].best<0.08)return null;
    return scored[0].item.index;
  }
  const DATE_KEYS=new Set(['dateOfBirth','fatherDob','motherDob','birthRegDate','birthIssuanceDate']);
  const MONTH_SHORT=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'],MONTH_LONG=['January','February','March','April','May','June','July','August','September','October','November','December'];
  // Reads the format a text date box expects from its placeholder/title (dd-mm-yyyy, yyyy-mm-dd, dd-mmm-yyyy...).
  function dateFormatHint(el){
    const hints=[el.placeholder,el.getAttribute?.('data-date-format'),el.getAttribute?.('data-format'),el.title,el.getAttribute?.('aria-label')].filter(Boolean).join(' ').toLowerCase();
    const m=hints.match(/\b(y{2,4}|d{1,2}|m{1,4})([-\/. ])(y{2,4}|d{1,2}|m{1,4})\2(y{2,4}|d{1,2}|m{1,4})\b/);
    if(!m)return null;const tokens=[m[1],m[3],m[4]];
    return new Set(tokens.map(t=>t[0])).size===3?{tokens,sep:m[2]}:null;
  }
  function renderDate(p,fmt){return fmt.tokens.map(t=>{if(t[0]==='d')return t.length===2?String(p.d).padStart(2,'0'):String(p.d);if(t[0]==='y')return t.length===2?String(p.y).slice(-2):String(p.y);return t.length===4?MONTH_LONG[p.m-1]:t.length===3?MONTH_SHORT[p.m-1]:(t.length===2?String(p.m).padStart(2,'0'):String(p.m));}).join(fmt.sep);}
  function selectIndex(options,value){
    lastSelectFuzzy=false;
    const canonical=raw=>{
      const original=String(raw??'').trim();
      let n=normalize(original.replace(/\+/g,' positive ').replace(/_/g,' '));
      n=n.replace(/\s+/g,' ').trim();
      const map={
        'a pos':'a positive','apos':'a positive','a neg':'a negative','aneg':'a negative',
        'b pos':'b positive','bpos':'b positive','b neg':'b negative','bneg':'b negative',
        'ab pos':'ab positive','abpos':'ab positive','ab neg':'ab negative','abneg':'ab negative',
        'o pos':'o positive','opos':'o positive','o neg':'o negative','oneg':'o negative',
        'muslim':'islam','hindu':'hinduism','christian':'christianity','bangladesh':'bangladeshi'
      };
      return map[n]||n;
    };
    const wanted=canonical(value);
    const all=Array.from(options||[]).map((option,index)=>({option,index}));
    const nonPlaceholder=all.filter(x=>!optionIsPlaceholder(x.option));
    const exact=needle=>nonPlaceholder.filter(x=>canonical(x.option.value)===needle||canonical(x.option.textContent)===needle);
    let found=exact(wanted);
    if(found.length===1)return found[0].index;
    if(found.length>1)return null;

    const monthNames=['january','february','march','april','may','june','july','august','september','october','november','december'];
    let monthIndex=monthNames.indexOf(wanted);
    if(monthIndex<0 && /^(?:0?[1-9]|1[0-2])$/.test(wanted))monthIndex=Number(wanted)-1;
    if(monthIndex>=0){
      const monthNo=monthIndex+1;
      const monthName=monthNames[monthIndex];
      found=nonPlaceholder.filter(x=>{
        const rawText=String(x.option.textContent||'').trim().toLowerCase();
        const rawValue=String(x.option.value||'').trim().toLowerCase();
        // Do not normalize away the hyphen before parsing labels such as "12 - December".
        const prefixedNumber=new RegExp(`^0?${monthNo}(?:\\s*[-–—:]\\s*|\\s+)`).test(rawText);
        const nameMatch=new RegExp(`(?:^|\\s)${monthName}(?:$|\\s)`).test(canonical(rawText));
        return rawValue===String(monthNo)||rawValue===String(monthNo).padStart(2,'0')||
          canonical(rawValue)===monthName||prefixedNumber||nameMatch;
      });
      if(found.length===1)return found[0].index;
      if(found.length>1)return null;
    }

    // Numeric values (year, day, weight etc.): exact value/text or a clearly
    // delimited leading numeric label only. No fuzzy partial-number matches.
    if(/^\d+(?:\.\d+)?$/.test(wanted)){
      found=nonPlaceholder.filter(x=>{
        const rawValue=String(x.option.value||'').trim();
        const rawText=String(x.option.textContent||'').trim();
        return rawValue===wanted||rawText===wanted||new RegExp(`^${wanted}(?:\\s|$)`).test(rawValue)||new RegExp(`^${wanted}(?:\\s|$)`).test(rawText);
      });
      return found.length===1?found[0].index:null;
    }

    const acronym=wanted.replace(/\s/g,'');
    if(['jsc','ssc','hsc'].includes(acronym)){
      found=nonPlaceholder.filter(x=>canonical(x.option.value).replace(/\s/g,'')===acronym||canonical(x.option.textContent).replace(/\s/g,'')===acronym);
      if(found.length===1)return found[0].index;
      if(found.length>1)return null;
    }
    const fuzzy=fuzzyPick(nonPlaceholder,wanted,canonical);
    if(fuzzy!==null){lastSelectFuzzy=true;return fuzzy;}
    const boardBase=wanted.replace(/\s+(?:education\s+)?board$/,'');
    if(boardBase&&boardBase!==wanted){
      found=exact(boardBase);
      if(found.length===1)return found[0].index;
      if(found.length>1)return null;
    }
    return null;
  }
  function dateInputValue(value){const parts=String(value||'').trim().match(/^(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{4})$/);return parts?`${parts[3]}-${parts[2].padStart(2,'0')}-${parts[1].padStart(2,'0')}`:String(value||'');}
  function radioOptionMatches(option,value){
    const canonical=raw=>{
      const bg=String(raw||'').trim().toLowerCase().replace(/[\s_]+/g,'').match(/^(a|b|ab|o)(\+|-|pos|positive|neg|negative)$/);if(bg)return 'blood '+bg[1]+(/^(\+|pos)/.test(bg[2])?'+':'-');
      const n=normalize(raw);
      if(/^(?:male|m|পুরুষ)(?:\s|$)/.test(n))return'male';
      if(/^(?:female|f|মহিলা|নারী)(?:\s|$)/.test(n))return'female';
      if(/^(?:yes|y|হ্যাঁ|জি)(?:\s|$)/.test(n))return'yes';
      if(/^(?:no|n|না)(?:\s|$)/.test(n))return'no';
      if(['single','unmarried','অবিবাহিত'].includes(n))return'single';
      if(['married','বিবাহিত'].includes(n))return'married';
      if(['islam','muslim','ইসলাম','মুসলিম'].includes(n))return'islam';
      if(['hinduism','hindu','হিন্দু'].includes(n))return'hindu';
      if(['christianity','christian','খ্রিস্টান'].includes(n))return'christian';
      if(['buddhism','buddhist','বৌদ্ধ'].includes(n))return'buddhist';
      return n;
    };
    return Boolean(canonical(option)&&canonical(option)===canonical(value));
  }
  function optionIsPlaceholder(option){if(!option)return true;const value=normalize(option.value),label=normalize(option.textContent);return !label||value==='-1'||/^(?:select|select one|choose|choose one|please select)(?: |$)/.test(label)||/^(?:select|select one|choose|choose one|please select)(?: |$)/.test(value);}
  if(globalThis.__SAFI_TEST__){globalThis.__SAFI_TEST_API__={normalize,tableRowLabel,match,compositeValue,selectIndex,dateInputValue,radioOptionMatches,toAsciiDigits,optionIsPlaceholder,savedValue,sameValue};return;}
  function candidate(el){if(!(el instanceof HTMLElement)||el.disabled||el.readOnly)return false;if(!/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))return false;return !['hidden','password','file','checkbox','submit','button','reset'].includes((el.type||'').toLowerCase());}
  function savedValue(profile,key,labels){if(key==='age')return S.ageFromDob(profile?.dateOfBirth?.en);if(key==='jscExamination')return'JSC';if(key==='sscExamination')return'SSC';if(key==='hscExamination')return'HSC';const pair=profile?.[key]||{};const strongest=String(labels?.[0]||'');const bn=(strongest.match(/[\u0980-\u09ff]/g)||[]).length;const latin=(strongest.match(/[a-z]/ig)||[]).length;const language=bn>latin?'bn':'en';return String(pair[language]??'');}
  function radioText(el){
    const labelled=el.labels?.[0];if(labelled&&labelled.querySelectorAll('input[type="radio"]').length<2)return text(labelled);
    const next=el.nextSibling?.nodeType===Node.TEXT_NODE?el.nextSibling.textContent:'';
    const near=String(next||'').replace(/\s+/g,' ').trim();
    return near||el.value||'';
  }
  function selectedRadioInGroup(el){
    const radios=Array.from(document.querySelectorAll('input[type="radio"]'));
    if(el.name)return radios.some(radio=>radio!==el&&radio.name===el.name&&radio.checked);
    const cell=el.closest('td,fieldset,[role="radiogroup"]');
    return cell?Array.from(cell.querySelectorAll('input[type="radio"]')).some(radio=>radio!==el&&radio.checked):false;
  }
  function formValue(key,value){return NUMERIC_KEYS.has(key)?toAsciiDigits(value):value;}
  // Which part of a split date a control is (day/month/year), judged by its own caption or name first.
  function dobPart(el){const sources=[precedingInlineCaption(el),el.name,el.id,el.getAttribute?.('aria-label'),el.placeholder];for(const source of sources){const n=normalize(String(source||'').replace(/[_-]+/g,' '));if(!n)continue;const hits=[['day',/(^| )(day|dd|দিন)( |$)/],['month',/(^| )(month|mm|মাস)( |$)/],['year',/(^| )(year|yy|yyyy|সাল|বছর)( |$)/]].filter(([,rule])=>rule.test(n));if(hits.length===1)return hits[0][0];}return '';}
  function fieldValue(el,key,labels){
    if(el.type==='radio'&&(key==='birthRegistration'||key==='nid'))return'Yes';
    if(el.type==='radio'&&key==='sex')return savedValue(state.profile,key,labels);
    if(el.type==='radio'&&key==='maritalStatus')return savedValue(state.profile,key,labels);
    if(/(?:jsc|ssc|hsc)Gpa$/.test(key)&&el.tagName==='SELECT'&&labels.some(label=>has(label,'result'))&&!labels.some(label=>has(label,'gpa')))return'GPA';
    const part=key==='dateOfBirth'?dobPart(el):'';const evidence=part||[hintFor(el),...labels].filter(Boolean).join(' | ');
    const raw=savedValue(state.profile,key,labels);
    const value=compositeValue(key,evidence,raw);
    // For split DOB controls, never send the entire DOB into a component select.
    if(key==='dateOfBirth'&&el.tagName==='SELECT'&&/^\d{1,2}\s*[/.-]\s*\d{1,2}\s*[/.-]\s*\d{4}$/.test(toAsciiDigits(raw))){
      if(has(evidence,'day')||has(evidence,'দিন'))return toAsciiDigits(raw).match(/^(\d{1,2})/)[1];
      if(has(evidence,'month')||has(evidence,'মাস'))return toAsciiDigits(raw).match(/^\d{1,2}\s*[/.-]\s*(\d{1,2})/)[1];
      if(has(evidence,'year')||has(evidence,'সাল')||has(evidence,'বছর'))return toAsciiDigits(raw).match(/(\d{4})$/)[1];
    }
    return formValue(key,value);
  }
  function digits(value){return toAsciiDigits(value).replace(/\D/g,'');}
  function isKnownWrongBirthRegistration(key,current){const expected=digits(savedValue(state.profile,'birthRegistration',[])),nid=digits(savedValue(state.profile,'nid',[])),shown=digits(current);return key==='birthRegistration'&&expected.length===17&&shown.length>0&&shown===nid&&shown!==expected;}
  function selectIsPlaceholder(el){return optionIsPlaceholder(el?.options?.[el.selectedIndex]);}
  function hasExistingValue(el,current){if(el.tagName==='SELECT')return !selectIsPlaceholder(el);return String(current||'').trim()!=='';}
  function inspectCore(el,index){const labels=labelsFor(el),contexts=contextsFor(el),selector=el.name?`name:${el.name}`:el.id?`id:${el.id}`:'',mapKey=location.hostname+location.pathname,learnedKey=selector&&state.formMappings?.[mapKey]?.[selector],exactKey=learnedKey||exactPoliceKey(el),found=exactKey?{key:exactKey,score:learnedKey?300:250,exact:true,learned:!!learnedKey}:(match(labels,contexts)||autocompleteMatch(el)),current=el.type==='radio'?(el.checked?'selected':''):(el.isContentEditable?el.textContent:el.value),raw=labels[0]||el.name||el.id||'Unlabelled field';if(!found)return{index,el,raw,status:'review',reason:'No safe field match',score:0};if(!compatible(el,found.key))return{index,el,raw,...found,status:'review',reason:'Input type is not compatible'};const repairing=isKnownWrongBirthRegistration(found.key,current);
    const isCid=el.closest?.('form')?.id==='applicationForm';const value=found.exact?formValue(found.key,isCid?cidValue(el,found.key,labels):policeValue(el,found.key,labels)):fieldValue(el,found.key,labels);
    if(el.type==='radio'){
      if(!value)return{index,el,raw,...found,status:'missing',reason:`No saved ${LABELS[found.key]} value in My Information; not filled to avoid guessing`};
      const option=normalize(radioText(el));
      const desired=String(value);
      const matches=found.exact&&['sex','maritalStatus','birthRegistration','nid'].includes(found.key)
        ? ((found.key==='sex'&&((desired==='1'&&has(option,'male')&&!has(option,'female'))||(desired==='2'&&has(option,'female'))))||
           (found.key==='maritalStatus'&&((desired==='1'&&has(option,'married')&&!has(option,'unmarried'))||(desired==='2'&&has(option,'single'))))||
           (['birthRegistration','nid'].includes(found.key)&&((desired==='1'&&has(option,'yes'))||(desired==='2'&&has(option,'no')))))
        : radioOptionMatches(radioText(el),value);
      if(!matches)return{index,el,raw,...found,status:'skipped',reason:'Different radio option'};
      if(el.checked)return{index,el,raw,...found,status:'skipped',reason:'Desired radio option already selected'};
      return{index,el,raw,...found,value,status:'ready',reason:'Exact radio option match'};
    }
    if(hasExistingValue(el,current)&&!repairing){if(value&&!sameValue(el,value))return{index,el,raw,...found,status:'review',reason:'Live mismatch: current form value differs from the saved profile; existing value was not overwritten'};return{index,el,raw,...found,status:'skipped',reason:value?'Existing value matches saved profile':'Existing page value protected'};}
    if(!value)return{index,el,raw,...found,status:'missing',reason:`No saved ${LABELS[found.key]} value in My Information; not filled to avoid guessing`};if(el.tagName==='SELECT'&&selectIndex(el.options,value)===null)return{index,el,raw,...found,status:'review',reason:'Saved value has no safe option on this form'};return{index,el,raw,...found,value,status:'ready',reason:repairing?'Repair previously misfilled NID':'Exact field and context match'};}
  function selectorOf(el){return el.name?`name:${el.name}`:el.id?`id:${el.id}`:'';}
  function isVisible(el){return Boolean(el.offsetParent||el.getClientRects?.().length);}
  function hasValueNow(el){if(el.type==='file')return Boolean(el.files?.length);if(el.type==='checkbox')return el.checked;if(el.type==='radio')return el.checked||selectedRadioInGroup(el);if(el.tagName==='SELECT')return !selectIsPlaceholder(el);return String(el.value||'').trim()!=='';}
  function isRequired(el,label){return Boolean(el.required||el.getAttribute?.('aria-required')==='true'||/\*\s*$/.test(String(label||'')));}
  function sameValue(el,value){if(el.type==='radio'||el.tagName==='SELECT')return expectedValue(el,value);const normalized=el.type==='date'?dateInputValue(value):el.type==='month'?dateInputValue(value).slice(0,7):value;return S.sameDate(el.value,normalized)||S.looseEqual(el.value,normalized);}
  // Wraps the exact-match engine with learned "never fill" rules, saved-value validation and required-field info.
  function inspect(el,index){
    const selector=selectorOf(el),learned=selector&&state.formMappings?.[location.hostname+location.pathname]?.[selector];
    let result;
    if(learned==='__ignore__')result={index,el,raw:labelsFor(el)[0]||el.name||el.id||'Unlabelled field',status:'skipped',reason:'You marked this field as never fill',ignored:true,learned:true,score:0};
    else{
      result=inspectCore(el,index);
      if(result.status==='ready'&&result.key){const check=S.validate(result.key,savedValue(state.profile,result.key,[result.raw]));if(!check.ok)result={...result,value:undefined,status:'review',invalid:true,reason:`Saved ${LABELS[result.key]||result.key} looks wrong (${check.reason}). Fix it in My Information; not filled.`};}
    }
    if(result.status==='ready'&&result.key&&DATE_KEYS.has(result.key)&&el.tagName==='INPUT'&&!['date','month','radio'].includes(el.type)&&/^\d{1,2}[\/.-]\d{1,2}[\/.-]\d{4}$/.test(String(result.value||''))){
      const fmt=dateFormatHint(el);
      if(fmt){const monthFirst=fmt.tokens[0][0]==='m'&&fmt.tokens[0].length<3;   // mm/dd/yyyy is ambiguous; yyyy-mm-dd and dd-mm-yyyy are not
        if(monthFirst)result={...result,value:undefined,status:'review',reason:'This date box expects the month first; not guessed. Enter it yourself.'};
        else{const parts=S.parseDmy(result.value);if(parts)result={...result,value:renderDate(parts,fmt),reason:`Date written as ${fmt.tokens.join(fmt.sep)} to match this box`};}}
    }
    if(el.tagName==='SELECT'&&result.status==='review'&&result.key&&/no safe option/.test(result.reason||'')&&!result.invalid){
      // The dropdown text may be in the other language than the label. Try the other saved language; never invent a value.
      const pair=state.profile?.[result.key]||{};
      for(const alt of [pair.bn,pair.en].map(v=>String(v??'')).filter(Boolean)){if(selectIndex(el.options,alt)!==null){result={...result,value:alt,status:'ready',reason:'Dropdown options use the other language; matched the saved value in that language'};break;}}
    }
    if(el.tagName==='SELECT'&&result.status==='ready'&&result.value){selectIndex(el.options,result.value);if(lastSelectFuzzy){result.fuzzy=true;result.reason='Closest option by spelling; please confirm the choice';}}
    if(el.tagName==='SELECT'&&result.status==='skipped'&&result.key&&filledEls.has(el)){selectIndex(el.options,savedValue(state.profile,result.key,[result.raw]));if(lastSelectFuzzy){result.fuzzy=true;result.reason='Closest option by spelling; please confirm the choice';}}
    if(result.status==='review'&&!result.key&&/captcha|security code|verification code|ক্যাপচা|নিরাপত্তা কোড/i.test(`${result.raw} ${el.name} ${el.id}`))result={...result,manual:true,reason:'CAPTCHA: type it yourself'};
    result.required=isRequired(el,result.raw);result.empty=!hasValueNow(el);result.selector=selector;return result;
  }
  function emitFieldEvents(el){for(const type of ['input','change','blur','focusout'])el.dispatchEvent(new Event(type,{bubbles:true}));}
  function expectedValue(el,value){if(el.type==='radio')return el.checked===true&&radioOptionMatches(radioText(el),value);if(el.tagName==='SELECT')return selectIndex(el.options,value)===el.selectedIndex;const normalized=el.type==='date'?dateInputValue(value):el.type==='month'?dateInputValue(value).slice(0,7):value;return String(el.value||'')===String(normalized);}
  function fill(el,value){if(!candidate(el)||!value)return false;if(!activeFillBatch.time)activeFillBatch.time=Date.now();rememberBeforeFill(el);el.focus?.({preventScroll:true});if(el.type==='radio'){const exactKey=exactPoliceKey(el),option=normalize(radioText(el)),desired=String(value);
    const exactMatch=exactKey&&['sex','maritalStatus','birthRegistration','nid'].includes(exactKey)
      ? ((exactKey==='sex'&&((desired==='1'&&has(option,'male')&&!has(option,'female'))||(desired==='2'&&has(option,'female'))))||
         (exactKey==='maritalStatus'&&((desired==='1'&&has(option,'married')&&!has(option,'unmarried'))||(desired==='2'&&has(option,'single'))))||
         (['birthRegistration','nid'].includes(exactKey)&&((desired==='1'&&has(option,'yes'))||(desired==='2'&&has(option,'no')))))
      : radioOptionMatches(radioText(el),value);
    if(!exactMatch)return false;el.click?.();const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'checked')?.set;if(!el.checked){if(setter)setter.call(el,true);else el.checked=true;}emitFieldEvents(el);return expectedValue(el,value);}if(el.tagName==='SELECT'){const index=selectIndex(el.options,value);if(index===null)return false;const setter=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'selectedIndex')?.set;if(setter)setter.call(el,index);else el.selectedIndex=index;emitFieldEvents(el);return expectedValue(el,value);}const proto=el instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;const setter=Object.getOwnPropertyDescriptor(proto,'value')?.set;const normalized=el.type==='date'?dateInputValue(value):el.type==='month'?dateInputValue(value).slice(0,7):value;if(setter)setter.call(el,normalized);else el.value=normalized;emitFieldEvents(el);return expectedValue(el,value);}
  let state={profile:{},fields:[],open:false,armed:false,enabled:true,settings:{highlight:true,guard:true,autoRescan:true,notify:true},trackedApps:[],lastFilled:0,lastFilledAt:0,lastScanAt:0,formMappings:{},jobApplications:[]};let undoStack=[];const filledEls=new WeakSet();
  function snapshot(el){return {el,tag:el.tagName,type:el.type||'',value:el.value,checked:!!el.checked,selectedIndex:el.selectedIndex};}
  function rememberBeforeFill(el){filledEls.add(el);if(!undoStack.length||undoStack[undoStack.length-1].time!==activeFillBatch.time)undoStack.push({time:activeFillBatch.time,items:[]});const batch=undoStack[undoStack.length-1];if(!batch.items.some(x=>x.el===el))batch.items.push(snapshot(el));}
  let activeFillBatch={time:0};
  function undoLastFill(){const batch=undoStack.pop();if(!batch)return {ok:false,error:'No recent autofill to undo.'};let restored=0;for(const item of batch.items){const el=item.el;if(!el?.isConnected)continue;try{if(item.type==='radio'||item.type==='checkbox'){el.checked=item.checked;emitFieldEvents(el);}else if(el.tagName==='SELECT'){el.selectedIndex=item.selectedIndex;emitFieldEvents(el);}else{el.value=item.value;emitFieldEvents(el);}restored++;filledEls.delete(el);}catch(_){}}state.fields=collect();state.lastFilled=0;if(state.open)render();return {ok:true,restored};}
function collect(){
    const base=Array.from(document.querySelectorAll('input,textarea,select')).filter(candidate).map(inspect);
    const boxes=Array.from(document.querySelectorAll('input[type="checkbox"]')).filter(box=>!box.disabled&&isVisible(box)).map((box,i)=>inspectBox(box,base.length+i,base)).filter(Boolean);
    const files=Array.from(document.querySelectorAll('input[type="file"]')).filter(node=>!node.disabled&&isVisible(node)).map((node,i)=>{const raw=labelsFor(node)[0]||node.name||node.id||'File upload',has=Boolean(node.files?.length);return {index:base.length+boxes.length+i,el:node,raw,selector:selectorOf(node),manual:true,upload:true,required:isRequired(node,raw),empty:!has,score:0,status:has?'skipped':'review',reason:has?'File already chosen':'Upload this file yourself (photo, signature or document)'};});
    return base.concat(boxes,files);
  }
  const SAME_ADDRESS=/same\s+as\s+(the\s+)?(present|current|permanent|above)|same\s+address|(present|current).{0,25}same|ঠিকানা.{0,20}একই|একই.{0,20}ঠিকানা/i;
  const AGREEMENT=/\b(agree|declar\w*|accept|terms|conditions|certify|undertake)\b|ঘোষণা|সম্মত|শর্ত|অঙ্গীকার/i;
  const ADDRESS_KEYS=['holding','village','post','postalCode','district','upazila','union','presentAddress'];
  function boxLabel(box){const labelled=box.labels?.[0];if(labelled)return text(labelled,200);const next=box.nextSibling?.nodeType===Node.TEXT_NODE?box.nextSibling.textContent:'';const near=String(next||'').replace(/\s+/g,' ').trim();return near||text(box.closest('label,td,li,div'),200)||box.name||box.id||'';}
  function inspectBox(box,index,peers){
    const raw=boxLabel(box)||'Checkbox',adapterForm=box.closest?.('form#applicationForm,form#app_form,form[name=app_form]');
    const base={index,el:box,raw,selector:selectorOf(box),checkbox:true,required:isRequired(box,raw),empty:!box.checked,score:0};
    if(SAME_ADDRESS.test(raw)||box.id==='same_as_present'){
      if(adapterForm)return {...base,status:'skipped',reason:'Handled by the site adapter'};
      if(box.checked)return {...base,status:'skipped',reason:'Already ticked'};
      const filledAddress=peers.filter(f=>ADDRESS_KEYS.includes(f.key)&&f.el&&hasValueNow(f.el)).length>=3;
      return filledAddress?{...base,status:'ready',value:'tick',reason:'Present address is filled: will tick "same as present"'}:{...base,status:'skipped',reason:'Ticks automatically once the present address is filled'};
    }
    if(AGREEMENT.test(raw))return box.checked?{...base,status:'skipped',reason:'Already ticked'}:{...base,status:'review',reason:'Declaration or agreement: read it and tick it yourself'};
    return null;
  }
  function tickBox(box){activeFillBatch.time||(activeFillBatch={time:Date.now()});rememberBeforeFill(box);box.click?.();if(!box.checked){const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'checked')?.set;setter?setter.call(box,true):(box.checked=true);}emitFieldEvents(box);return box.checked;}
  async function tickReadyBoxes(){let n=0;state.fields=collect();for(const f of state.fields){if(f.checkbox&&f.status==='ready'&&f.value==='tick'&&tickBox(f.el)){n++;await wait(150);}}return n;}function summary(){const result=['ready','review','missing','skipped'].reduce((out,key)=>(out[key]=visibleFields().filter(field=>field.status===key).length,out),{});result.total=visibleFields().length;result.filled=state.lastFilled||0;return result;}
  function visibleFields(){return state.fields.filter(field=>field.reason!=='Different radio option');}
  const wait=milliseconds=>new Promise(resolve=>setTimeout(resolve,milliseconds));
  async function fullScan(){state.armed=true;await wait(650);state.fields=collect();await wait(350);state.fields=collect();state.lastFilled=0;state.lastScanAt=Date.now();return summary();}
  function readiness(){const s=summary(),total=s.total||0,score=total?Math.round((s.skipped+s.ready)/total*100):0,requiredOpen=visibleFields().filter(f=>f.required&&f.empty&&f.status!=='skipped'&&f.el.type!=='radio'&&isVisible(f.el)).length;return {score,ready:s.ready,review:s.review,missing:s.missing,skipped:s.skipped,total,requiredOpen};}
  // Dependent dropdowns (district -> upazila) load via AJAX: wait briefly, and longer only if the page actually changes.
  async function waitForSelectSettlement(){await new Promise(resolve=>{let done=false,first=0,quiet=0,hard=0;const finish=()=>{if(done)return;done=true;observer.disconnect();clearTimeout(first);clearTimeout(quiet);clearTimeout(hard);resolve();};const observer=new MutationObserver(()=>{clearTimeout(first);clearTimeout(quiet);quiet=setTimeout(finish,160);});observer.observe(document.documentElement,{subtree:true,childList:true});first=setTimeout(finish,350);hard=setTimeout(finish,900);});}
  async function fillReadyFields(keepBatch){if(state.enabled===false)return {...summary(),filled:0,disabled:true};if(!keepBatch)activeFillBatch={time:Date.now()};let filled=0;for(let pass=0;pass<8;pass++){state.fields=collect();let progress=false;for(const field of state.fields){if(field.checkbox||field.status!=='ready'||!fill(field.el,field.value))continue;filled++;progress=true;if(field.el.tagName==='SELECT'||field.el.type==='radio')await waitForSelectSettlement();}if(!progress)break;}
    const policeForm=document.querySelector('form#app_form, form[name=app_form]');
    if(policeForm){const copy=policeForm.querySelector('input#copy[name=copy][type=checkbox]');const present=['present_care','present_vill','menu_one','menu_one_list','present_post','present_pcode'].map(name=>policeForm.elements.namedItem(name));const ready=present.every(el=>el && (el.tagName==='SELECT' ? !selectIsPlaceholder(el) : String(el.value||'').trim()!==''));if(copy&&ready&&!copy.checked){copy.click();emitFieldEvents(copy);await wait(180);filled++;}}
    const cidForm=document.getElementById('applicationForm');
    const sameAddress=cidForm?.querySelector('#same_as_present');
    if(sameAddress && !sameAddress.checked){
      const presentReady=['present_careof','present_village','present_district','present_upazila','present_post','present_postcode'].every(id=>{const el=cidForm.querySelector('#'+CSS.escape(id));return el && String(el.value||'').trim()!=='' && !(el.tagName==='SELECT'&&selectIsPlaceholder(el));});
      if(presentReady){rememberBeforeFill(sameAddress);sameAddress.click();emitFieldEvents(sameAddress);filled++;await wait(100);}
    }
    filled+=await tickReadyBoxes();state.fields=collect();state.lastFilled=filled;if(filled)state.lastFilledAt=Date.now();return summary();}
  // ===================== v37 interface layer =====================
  // The panel, suggestion bubble and toast live in a Shadow DOM so a website's CSS can never break them.
  const PANEL_CSS=`
  *{box-sizing:border-box}[hidden]{display:none!important}
  .layer{font:13px/1.45 'Segoe UI',system-ui,'Noto Sans Bengali','Nirmala UI',sans-serif;color:#eaf0ff}
  button{font:inherit;cursor:pointer}button:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid #e6c46a;outline-offset:2px}
  .panel{position:fixed;top:16px;right:16px;width:min(392px,calc(100vw - 24px));max-height:calc(100vh - 32px);display:flex;flex-direction:column;background:#0a1226;border:1px solid rgba(207,169,78,.5);border-radius:18px;box-shadow:0 28px 80px rgba(0,0,0,.55);overflow:hidden}
  header{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 14px;background:linear-gradient(180deg,#121c3c,#0a1226);border-bottom:1px solid rgba(214,226,255,.12)}
  .brand{display:flex;align-items:center;gap:10px;min-width:0}.brand div{min-width:0}
  .brand strong{display:block;font:600 16px 'Segoe UI',system-ui,'Noto Sans Bengali','Nirmala UI',sans-serif;letter-spacing:.2px}
  .brand small{display:block;color:#9aa8c9;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .mini{flex:none;width:30px;height:30px;border-radius:50%;background:radial-gradient(circle,#0a1226 0 40%,transparent 41%),conic-gradient(#cfa94e,#f3dc95,#cfa94e,#8f6f26,#cfa94e)}
  .hbtns{display:flex;gap:4px}.hbtns button{width:30px;height:30px;border:0;border-radius:8px;background:transparent;color:#eaf0ff;font-size:18px;line-height:1}.hbtns button:hover{background:rgba(214,226,255,.1)}
  .body{display:flex;flex-direction:column;gap:10px;padding:12px 14px 14px;min-height:0;overflow:hidden}
  .panel.min .body{display:none}
  .hero{display:flex;align-items:center;gap:14px;padding:12px;border-radius:14px;background:rgba(214,226,255,.05);border:1px solid rgba(214,226,255,.1)}
  .seal{--p:0;position:relative;flex:none;width:78px;height:78px;border-radius:50%;display:grid;place-items:center;background:conic-gradient(#cfa94e calc(var(--p)*1%),rgba(214,226,255,.14) 0)}
  .seal::before{content:"";position:absolute;inset:8px;border-radius:50%;background:#0a1226}
  .seal::after{content:"";position:absolute;inset:0;border-radius:50%;background:repeating-conic-gradient(from 0deg,#0a1226 0 1.2deg,transparent 1.2deg 12deg)}
  .seal b{position:relative;z-index:1;font:700 22px 'Segoe UI',system-ui,'Noto Sans Bengali','Nirmala UI',sans-serif;color:#f6e7b4}.seal b i{font:600 11px 'Segoe UI',sans-serif;font-style:normal;color:#9aa8c9;margin-left:1px}
  .hero-text{min-width:0;display:grid;gap:4px}.hero-text strong{font-size:14px;font-weight:650}.hero-text small{color:#9aa8c9}
  .badge{justify-self:start;padding:2px 9px;border-radius:99px;border:1px solid rgba(207,169,78,.55);color:#f0d58a;font-size:11px}
  .actions{display:grid;grid-template-columns:1.4fr 1fr 1fr;gap:7px}
  .actions button,.foot button{padding:9px 8px;border-radius:10px;border:1px solid rgba(214,226,255,.22);background:rgba(214,226,255,.06);color:#eaf0ff;font-weight:600}
  .actions button:hover,.foot button:hover{background:rgba(214,226,255,.13)}
  button.pri,.actions .primary{border-color:rgba(255,255,255,.25);background:linear-gradient(135deg,#5b8dff,#3b6cf4 48%,#1fb9d0);color:#fff}
  button.pri:hover,.actions .primary:hover{filter:brightness(1.08);background:linear-gradient(135deg,#5b8dff,#3b6cf4 48%,#1fb9d0)}
  .chips{display:flex;flex-wrap:wrap;gap:6px}
  .chips button{padding:4px 10px;border-radius:99px;border:1px solid rgba(214,226,255,.2);background:transparent;color:#d3dcf6;font-size:12px}
  .chips button[aria-pressed=true]{background:#eaf0ff;color:#0a1226;border-color:#eaf0ff;font-weight:650}
  .search{width:100%;padding:9px 11px;border-radius:10px;border:1px solid rgba(214,226,255,.22);background:#070c1b;color:#eaf0ff;font:inherit}
  .list{display:grid;gap:7px;overflow:auto;min-height:60px;max-height:44vh;padding-right:2px}
  .empty{margin:6px 0;color:#9aa8c9}
  .item{padding:9px 10px 9px 12px;border-radius:10px;background:rgba(214,226,255,.05);border-left:4px solid #8d9abb;display:grid;gap:4px}
  .item.tone-ready{border-color:#38d39f}.item.tone-review{border-color:#f2b640}.item.tone-bad{border-color:#f0606e}.item.tone-missing{border-color:#62bdf0}.item.tone-done{border-color:#38d39f;background:rgba(56,211,159,.1)}
  .item b{font-weight:650;overflow-wrap:anywhere}.item small{color:#aab8d9;overflow-wrap:anywhere}
  .val{justify-self:start;max-width:100%;padding:2px 8px;border-radius:6px;background:#070c1b;color:#f6e7b4;font:12px ui-monospace,Consolas,monospace;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .tags{display:flex;flex-wrap:wrap;gap:4px}.tag{padding:1px 7px;border-radius:99px;background:rgba(214,226,255,.1);color:#d3dcf6;font-size:11px}.tag.req{background:rgba(240,96,110,.2);color:#ffb3bb}
  .row{display:flex;flex-wrap:wrap;gap:5px;margin-top:2px}
  .row button,.mapper button{padding:4px 9px;border-radius:8px;border:1px solid rgba(214,226,255,.22);background:transparent;color:#eaf0ff;font-size:12px}
  .row button:hover,.mapper button:hover{background:rgba(214,226,255,.12)}
  .mapper{display:flex;flex-wrap:wrap;gap:6px;margin-top:4px}.mapper select{flex:1 1 160px;min-width:0;padding:5px 7px;border-radius:8px;border:1px solid rgba(214,226,255,.3);background:#070c1b;color:#eaf0ff;font:inherit}
  .foot{display:flex;gap:7px}.foot button{flex:1}
  .toast{position:fixed;left:50%;bottom:22px;transform:translateX(-50%);display:flex;align-items:center;gap:10px;max-width:min(520px,calc(100vw - 24px));padding:10px 12px;border-radius:12px;background:#eaf0ff;color:#0a1226;border:1px solid #cfa94e;box-shadow:0 14px 40px rgba(0,0,0,.45);font-weight:600}
  .toast button{border:0;border-radius:8px;padding:5px 10px;background:#0a1226;color:#eaf0ff;font-weight:650}.toast .x{background:transparent;color:#0a1226;font-size:16px;padding:2px 6px}
  .suggest{position:fixed;display:flex;align-items:center;gap:8px;max-width:310px;padding:5px 5px 5px 11px;border-radius:10px;background:#0a1226;color:#eaf0ff;border:1px solid #cfa94e;box-shadow:0 10px 28px rgba(0,0,0,.5)}
  .suggest span{overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-weight:650}.suggest button{border:0;border-radius:7px;padding:5px 11px;background:#cfa94e;color:#1d1606;font-weight:700}
  @media (prefers-reduced-motion:no-preference){.toast{animation:rise .18s ease-out}@keyframes rise{from{opacity:0;transform:translate(-50%,8px)}}}`;
  const PAGE_CSS=`
  [data-safi-s=ready]{outline:2px solid #2fd39a!important;outline-offset:1px!important}
  [data-safi-s=review]{outline:2px solid #f0b43c!important;outline-offset:1px!important}
  [data-safi-s=bad]{outline:2px solid #ef5b6b!important;outline-offset:1px!important}
  [data-safi-s=missing]{outline:2px dashed #55b8f0!important;outline-offset:1px!important}
  [data-safi-s=done]{outline:2px solid #2fd39a!important;outline-offset:1px!important;box-shadow:0 0 0 4px rgba(47,211,154,.18)!important}
  [data-safi-flash]{outline:3px solid #cfa94e!important;outline-offset:2px!important;box-shadow:0 0 0 7px rgba(207,169,78,.4)!important}`;
  const DEFAULT_UI_SETTINGS={highlight:true,guard:true,autoRescan:true,notify:true};
  let host=null,shadow=null,filter='all',query='',busy=false,openMap=null,toastTimer=0,domObserver=null,rescanTimer=0;
  const esc=value=>String(value??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
  const sendBg=message=>new Promise(resolve=>{try{chrome.runtime.sendMessage(message,response=>resolve(chrome.runtime.lastError?{ok:false,error:chrome.runtime.lastError.message}:response));}catch(error){resolve({ok:false,error:error.message});}});
  const labelOf=key=>LABELS[key]||String(key).replace(/([A-Z])/g,' $1').replace(/^./,x=>x.toUpperCase());

  function ui(){
    if(host?.isConnected)return shadow;
    host=document.createElement('div');host.id='safi-host';
    host.style.cssText='all:initial;position:fixed;top:0;left:0;width:0;height:0;z-index:2147483647';
    shadow=host.attachShadow({mode:'open'});
    shadow.innerHTML=`<style>${PANEL_CSS}</style><div class="layer"><div class="suggest" hidden><span></span><button type="button">Use</button></div><div class="toast" role="status" aria-live="polite" hidden></div></div>`;
    document.documentElement.append(host);
    if(!document.getElementById('safi-page-style')){const style=document.createElement('style');style.id='safi-page-style';style.textContent=PAGE_CSS;(document.head||document.documentElement).append(style);}
    return shadow;
  }
  function toast(message,action,ttl=9000){
    const box=ui().querySelector('.toast');
    box.innerHTML=`<span></span>${action?`<button type="button" data-a>${esc(action.label)}</button>`:''}<button type="button" class="x" aria-label="Dismiss">×</button>`;
    box.querySelector('span').textContent=message;
    box.querySelector('.x').onclick=()=>{box.hidden=true;};
    if(action)box.querySelector('[data-a]').onclick=()=>{box.hidden=true;action.run();};
    box.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>{box.hidden=true;},ttl);
  }
  async function copyText(value){
    try{await navigator.clipboard.writeText(value);return true;}
    catch(_){try{const area=document.createElement('textarea');area.value=value;area.style.cssText='position:fixed;opacity:0;top:0;left:0';document.body.append(area);area.select();const ok=document.execCommand('copy');area.remove();return ok;}catch(__){return false;}}
  }
  function adapterName(){
    if(document.getElementById('applicationForm'))return 'CID / Teletalk adapter';
    if(document.querySelector('form#app_form,form[name=app_form]'))return 'Bangladesh Police adapter';
    if((state.trackedApps||[]).some(app=>app.origin===location.origin))return 'Tracked site';
    return 'Smart matcher';
  }
  function toneOf(f){
    if(f.invalid||/^Live mismatch/.test(f.reason||''))return 'bad';
    if(f.status==='ready')return 'ready';
    if(f.status==='missing')return 'missing';
    if(f.status==='review')return f.key?'review':'plain';
    return filledEls.has(f.el)?'done':'plain';
  }
  function applyHighlights(){
    document.querySelectorAll('[data-safi-s]').forEach(node=>node.removeAttribute('data-safi-s'));
    if(!state.open||state.settings?.highlight===false)return;
    for(const f of state.fields){const tone=toneOf(f);if(tone!=='plain'&&f.el?.isConnected)f.el.setAttribute('data-safi-s',tone);}
  }
  function flash(el){el.setAttribute('data-safi-flash','1');setTimeout(()=>el.removeAttribute('data-safi-flash'),1700);}
  function locate(f){if(!f.el?.isConnected)return;f.el.scrollIntoView({block:'center',behavior:'smooth'});flash(f.el);}

  function itemHtml(f){
    const tone=toneOf(f),i=f.index,pair=f.key&&state.profile?.[f.key];
    const tags=[f.required?'<span class="tag req">Required</span>':'',f.learned?'<span class="tag">Learned</span>':f.exact?'<span class="tag">Adapter</span>':'',f.fuzzy?'<span class="tag">Check spelling</span>':'',f.manual?'<span class="tag">Manual step</span>':'',f.key?`<span class="tag">${esc(labelOf(f.key))}</span>`:''].join('');
    const acts=[];
    if(f.status==='ready')acts.push(`<button class="pri" data-act="fill" data-i="${i}">Fill</button>`);
    if(f.checkbox&&f.status==='review')acts.unshift(`<button class="pri" data-act="tick" data-i="${i}">Tick it</button>`);
    acts.push(`<button data-act="locate" data-i="${i}">Locate</button>`);
    if(pair?.en)acts.push(`<button data-act="copy-en" data-i="${i}">Copy EN</button>`);
    if(pair?.bn)acts.push(`<button data-act="copy-bn" data-i="${i}">Copy বাংলা</button>`);
    if(f.selector&&f.learned)acts.push(`<button data-act="forget" data-i="${i}">Forget mapping</button>`);
    else if(f.selector&&!f.manual&&!f.checkbox&&(f.status==='review'||f.status==='missing'))acts.push(`<button data-act="map" data-i="${i}">Map field</button>`);
    const options=[...Object.keys(state.profile||{}),'age'].map(key=>`<option value="${esc(key)}">${esc(labelOf(key))}</option>`).join('');
    const mapper=openMap===i?`<div class="mapper"><select aria-label="Profile field for ${esc(f.raw)}"><option value="">Choose a profile field…</option>${options}<option value="__ignore__">Never fill this field</option></select><button class="pri" data-act="map-save" data-i="${i}">Save</button><button data-act="map-cancel" data-i="${i}">Cancel</button></div>`:'';
    return `<article class="item tone-${tone}" role="listitem"><b>${esc(f.raw)}</b><div class="tags">${tags}</div><small>${esc(f.reason)}</small>${f.status==='ready'&&f.value?`<span class="val" title="${esc(f.value)}">${esc(f.value)}</span>`:''}<div class="row">${acts.join('')}</div>${mapper}</article>`;
  }
  function renderList(){
    const node=shadow?.querySelector('.panel');if(!node)return;
    const needle=query.trim().toLowerCase(),order={review:0,missing:1,ready:2,skipped:3};
    const fields=visibleFields().filter(f=>(filter==='all'||f.status===filter)&&(!needle||`${f.raw} ${f.reason} ${f.key||''} ${f.selector||''}`.toLowerCase().includes(needle)));
    fields.sort((a,b)=>(order[a.status]??9)-(order[b.status]??9)||a.index-b.index);
    node.querySelector('.list').innerHTML=fields.length?fields.slice(0,250).map(itemHtml).join(''):`<p class="empty">${state.fields.length?'No fields match this filter.':'No fillable fields found yet. Scan again once the form has finished loading.'}</p>`;
  }
  function render(){
    if(!state.open)return;
    const node=panel(),s=summary(),r=readiness();
    node.querySelector('[data-site]').textContent=location.hostname;
    node.querySelector('[data-seal]').style.setProperty('--p',r.score);
    node.querySelector('[data-score]').textContent=r.score;
    node.querySelector('[data-adapter]').textContent=adapterName();
    node.querySelector('[data-headline]').textContent=!s.total?'No fillable fields found':r.requiredOpen?`${r.requiredOpen} required field${r.requiredOpen===1?'':'s'} still empty`:s.review?`${s.review} field${s.review===1?'':'s'} need your decision`:s.ready?`${s.ready} field${s.ready===1?'':'s'} ready to fill`:'Everything safe is filled';
    {const manual=visibleFields().filter(f=>f.manual&&f.empty).length;node.querySelector('[data-subline]').textContent=`${s.total} fields scanned${s.filled?`, ${s.filled} filled just now`:''}${manual?`, ${manual} manual step${manual===1?'':'s'} left (upload/CAPTCHA)`:''}`;}
    const chips=[['all','All',s.total],['ready','Ready',s.ready],['review','Review',s.review],['missing','Missing',s.missing],['skipped','Protected',s.skipped]];
    node.querySelector('.chips').innerHTML=chips.map(([key,label,count])=>`<button type="button" data-filter="${key}" aria-pressed="${filter===key}">${label} ${count}</button>`).join('');
    renderList();applyHighlights();
  }
  function panel(){
    const root=ui();let node=root.querySelector('.panel');if(node)return node;
    node=document.createElement('aside');node.className='panel';node.setAttribute('role','dialog');node.setAttribute('aria-label','Safi Assistant');
    node.innerHTML=`<header><div class="brand"><span class="mini" aria-hidden="true"></span><div><strong>Safi Assistant</strong><small data-site></small></div></div><div class="hbtns"><button type="button" data-min aria-label="Minimize panel" title="Minimize">–</button><button type="button" data-close aria-label="Close panel" title="Close">×</button></div></header><div class="body"><section class="hero"><div class="seal" data-seal><b><span data-score>0</span><i>%</i></b></div><div class="hero-text"><strong data-headline></strong><small data-subline></small><span class="badge" data-adapter></span></div></section><div class="actions"><button type="button" class="primary" data-fill>Auto Fill</button><button type="button" data-refresh>Scan again</button><button type="button" data-undo>Undo</button></div><div class="chips" role="group" aria-label="Filter fields"></div><input class="search" type="search" placeholder="Search fields on this page" aria-label="Search fields"><div class="list" role="list"></div><div class="foot"><button type="button" data-verify>Final check</button><button type="button" data-report>Copy report</button></div></div>`;
    root.querySelector('.layer').append(node);
    node.querySelector('[data-close]').onclick=closePanel;
    node.querySelector('[data-min]').onclick=()=>node.classList.toggle('min');
    node.querySelector('[data-fill]').onclick=()=>runAuto();
    node.querySelector('[data-refresh]').onclick=async()=>{await fullScan();render();};
    node.querySelector('[data-undo]').onclick=()=>{const result=undoLastFill();toast(result.ok?`Undone: restored ${result.restored} field(s).`:result.error);};
    node.querySelector('[data-verify]').onclick=()=>runFinalCheck();
    node.querySelector('[data-report]').onclick=async()=>toast(await copyText(buildReport())?'Report copied. It lists fields and reasons only, no personal values.':'The browser blocked copying.');
    node.querySelector('.search').oninput=event=>{query=event.target.value;renderList();};
    node.querySelector('.chips').onclick=event=>{const button=event.target.closest('[data-filter]');if(button){filter=button.dataset.filter;render();}};
    node.querySelector('.list').onclick=handleListClick;
    return node;
  }
  function closePanel(){shadow?.querySelector('.panel')?.remove();state.open=false;applyHighlights();}

  async function runFill(){
    if(busy)return;busy=true;
    try{
      const result=await fillReadyFields();
      if(result.disabled){toast('Autofill is turned off in the extension settings.');return;}
      render();const issues=finalCheck();
      toast(`${result.filled} field${result.filled===1?'':'s'} filled${issues.length?`, ${issues.length} need attention`:''}. Check the form before submitting.`,{label:'Undo',run:()=>{undoLastFill();render();}});
    }finally{busy=false;}
  }
  // One click: detect, fill, choose dropdowns/radios, tick address boxes, wait for dependent dropdowns, re-check.
  async function runAuto(opts={}){
    if(busy)return null;busy=true;
    try{
      if(state.enabled===false){if(!opts.quiet)toast('Autofill is turned off in the extension settings.');return null;}
      state.armed=true;if(!opts.quiet)state.open=true;state.fields=collect();activeFillBatch={time:Date.now()};
      let total=0,rounds=0;
      for(;rounds<5;rounds++){
        const result=await fillReadyFields(true),n=result.filled||0;total+=n;
        if(!n)break;
        await wait(700);             // let AJAX dropdowns and page scripts react, then look again
      }
      state.fields=collect();state.lastFilled=total;if(total)state.lastFilledAt=Date.now();state.autoWatch=true;
      const issues=finalCheck(),s=summary(),manual=visibleFields().filter(f=>f.manual&&f.empty).length;
      if(!opts.quiet)filter=(issues.length||s.review)?'review':'all';
      render();
      const extra=`${issues.length?`, ${issues.length} need attention`:''}${manual?`, ${manual} manual step${manual===1?'':'s'} (upload/CAPTCHA)`:''}${s.missing?`, ${s.missing} have no saved value`:''}`;
      const undo={label:'Undo',run:()=>{undoLastFill();render();}};
      if(opts.quiet){if(total)toast(`Filled ${total} new field${total===1?'':'s'} on this step${extra}.`,undo);}
      else toast(total?`Auto Fill: ${total} field${total===1?'':'s'} filled${extra}. Read the form before submitting.`:`Auto Fill: nothing new to fill on this page${extra}.`,total?undo:null);
      if(!opts.quiet&&issues.length)locate(issues[0].field);
      return {total,rounds,issues:issues.length,manual};
    }finally{busy=false;}
  }
  async function fillOne(f){
    activeFillBatch={time:Date.now()};
    if(f.checkbox){tickBox(f.el);state.fields=collect();state.lastFilledAt=Date.now();return render();}
    if(fill(f.el,f.value)){await wait(f.el.tagName==='SELECT'||f.el.type==='radio'?350:0);state.lastFilled=1;state.lastFilledAt=Date.now();state.fields=collect();flash(f.el);}
    else{f.status='review';f.reason='This site rejected the value; review manually';}
    render();
  }
  async function copyField(f,lang){
    const value=f.key==='age'?S.ageFromDob(state.profile?.dateOfBirth?.en):String(state.profile?.[f.key]?.[lang]??'');
    if(!value)return toast('No saved value to copy.');
    toast(await copyText(lang==='bn'?value:formValue(f.key,value))?`${labelOf(f.key)} copied. Paste it into the field yourself.`:'The browser blocked copying.');
  }
  async function saveMapping(f,profileKey){
    if(!profileKey)return toast('Choose a profile field first.');
    const result=await sendBg({type:'SAVE_FIELD_MAPPING',host:location.hostname,path:location.pathname,selector:f.selector,profileKey});
    if(!result?.ok)return toast(result?.error||'Could not save the mapping.');
    openMap=null;await load();await fullScan();render();
    toast(profileKey==='__ignore__'?'This field will never be filled on this page.':'Mapping saved for this page.');
  }
  async function forgetMapping(f){
    const result=await sendBg({type:'DELETE_FIELD_MAPPING',host:location.hostname,path:location.pathname,selector:f.selector});
    if(!result?.ok)return toast(result?.error||'Could not remove the mapping.');
    await load();await fullScan();render();toast('Mapping removed.');
  }
  function handleListClick(event){
    const button=event.target.closest('button[data-act]');if(!button)return;
    const f=state.fields.find(item=>item.index===Number(button.dataset.i));if(!f)return;
    const act=button.dataset.act;
    if(act==='locate')return locate(f);
    if(act==='fill')return fillOne(f);
    if(act==='tick'){activeFillBatch={time:Date.now()};tickBox(f.el);state.fields=collect();return render();}
    if(act==='copy-en')return copyField(f,'en');
    if(act==='copy-bn')return copyField(f,'bn');
    if(act==='map'){openMap=f.index;return renderList();}
    if(act==='map-cancel'){openMap=null;return renderList();}
    if(act==='map-save')return saveMapping(f,button.closest('article').querySelector('select').value);
    if(act==='forget')return forgetMapping(f);
  }

  // Things worth stopping for before a form is submitted.
  function finalCheck(scope){
    const issues=[];
    for(const f of state.fields){
      if(scope&&!scope.contains(f.el))continue;
      if(f.status==='review'&&/^Live mismatch/.test(f.reason))issues.push({type:'mismatch',field:f});
      else if(f.invalid)issues.push({type:'invalid',field:f});
      else if(f.required&&f.empty&&f.status!=='skipped'&&f.el.type!=='radio'&&isVisible(f.el))issues.push({type:'required',field:f});
    }
    return issues;
  }
  async function runFinalCheck(){
    state.fields=collect();state.open=true;const issues=finalCheck();render();
    if(!issues.length){toast('Final check passed: no mismatched, invalid or empty required fields. Still read the form once before submitting.');return issues;}
    locate(issues[0].field);
    toast(`${issues.length} thing${issues.length===1?'':'s'} to check: ${issues.slice(0,3).map(i=>i.field.raw).join(', ')}${issues.length>3?'…':''}`);
    return issues;
  }
  function buildReport(){
    const s=summary(),r=readiness();
    const lines=['Safi Assistant report',location.href,`${s.total} fields: ${s.ready} ready, ${s.review} review, ${s.missing} missing, ${s.skipped} protected. Readiness ${r.score}%.`,''];
    for(const f of visibleFields())if(f.status!=='skipped')lines.push(`[${f.status}] ${f.raw}${f.selector?` (${f.selector})`:''}: ${f.reason}`);
    return lines.join('\n');
  }

  // ----- Inline suggestion bubble -----
  function hideSuggestion(){const box=shadow?.querySelector('.suggest');if(box)box.hidden=true;}
  async function applySuggestion(box,button){
    const field=box._field;if(!field||button.dataset.busy==='1')return;
    button.dataset.busy='1';button.disabled=true;activeFillBatch={time:Date.now()};
    const applied=fill(field.el,field.value);await wait(field.el.tagName==='SELECT'?450:120);
    if(applied&&expectedValue(field.el,field.value)){button.textContent='Added';hideSuggestion();state.lastFilledAt=Date.now();state.fields=collect();state.lastFilled=1;if(state.open)render();}
    else{button.textContent='Could not add';setTimeout(()=>{button.disabled=false;button.textContent='Use';button.dataset.busy='';},1400);}
  }
  function showSuggestion(target){
    if(!state.armed||state.enabled===false||!candidate(target)||String(target.value||target.textContent||'').trim())return hideSuggestion();
    const field=inspect(target,-1);if(field.status!=='ready')return hideSuggestion();
    const box=ui().querySelector('.suggest'),rect=target.getBoundingClientRect(),button=box.querySelector('button');
    box._field=field;box.querySelector('span').textContent=field.value;box.querySelector('span').title=field.value;box.hidden=false;
    box.style.left=`${Math.max(8,Math.min(rect.left,innerWidth-320))}px`;box.style.top=`${Math.max(8,Math.min(rect.bottom+6,innerHeight-48))}px`;
    button.textContent='Use';button.disabled=false;button.dataset.busy='';
    const use=event=>{event.preventDefault();event.stopPropagation();applySuggestion(box,button);};
    button.onpointerdown=use;button.onclick=use;
  }
  const fromSafi=event=>Boolean(host&&event.composedPath?.().includes(host));
  document.addEventListener('focusin',event=>{if(!fromSafi(event))showSuggestion(event.target);},true);
  document.addEventListener('click',event=>{if(fromSafi(event))return;if(candidate(event.target))showSuggestion(event.target);else hideSuggestion();},true);
  document.addEventListener('input',event=>{if(!fromSafi(event))showSuggestion(event.target);},true);
  document.addEventListener('keydown',event=>{
    const box=shadow?.querySelector('.suggest');
    if(event.altKey&&event.shiftKey&&event.key.toLowerCase()==='u'){event.preventDefault();const result=undoLastFill();toast(result.ok?`Undone: restored ${result.restored} field(s).`:result.error);}
    if(event.altKey&&event.shiftKey&&event.key.toLowerCase()==='a'){event.preventDefault();load().then(runAuto);}
    if(event.altKey&&event.shiftKey&&event.key.toLowerCase()==='f'){event.preventDefault();state.open=true;fullScan().then(render);}
    if(event.key==='Escape')hideSuggestion();
    if(event.key==='Enter'&&box&&!box.hidden&&document.activeElement===box._field?.el){event.preventDefault();box.querySelector('button').click();}
  },true);

  // ----- Pre-submit guard: only after Safi filled something on this page -----
  document.addEventListener('submit',event=>{
    if(state.settings?.guard===false||state.enabled===false||!state.lastFilledAt)return;
    const form=event.target;if(!(form instanceof HTMLFormElement))return;
    state.fields=collect();const issues=finalCheck(form);if(!issues.length)return;
    const lines=issues.slice(0,6).map(item=>`• ${item.field.raw}: ${item.type==='required'?'required but empty':item.type==='invalid'?'saved value looks wrong':'differs from your saved information'}`);
    const message=`Safi Assistant found ${issues.length} thing${issues.length===1?'':'s'} to check before submitting:\n\n${lines.join('\n')}${issues.length>6?'\n…':''}\n\nজমা দেওয়ার আগে একবার দেখে নিন। Submit anyway?`;
    if(!window.confirm(message)){event.preventDefault();event.stopImmediatePropagation();state.open=true;render();issues[0].field&&locate(issues[0].field);}
  },true);

  // ----- Keep the scan fresh when multi-step forms add or reveal fields -----
  let followRuns=0;
  function watchDom(){
    if(domObserver)return;
    domObserver=new MutationObserver(mutations=>{
      if(busy||mutations.every(m=>host&&host.contains(m.target)))return;
      const following=()=>state.autoWatch&&state.settings?.followUp!==false&&state.enabled!==false&&followRuns<12;
      if(!(state.open&&state.settings?.autoRescan!==false)&&!following())return;
      clearTimeout(rescanTimer);
      rescanTimer=setTimeout(async()=>{
        if(busy)return;state.fields=collect();if(state.open)render();
        // A later step of the same form appeared: fill only its empty, verified fields.
        if(following()&&state.fields.some(f=>f.status==='ready')){followRuns++;await runAuto({quiet:true});}
      },1200);
    });
    domObserver.observe(document.documentElement,{childList:true,subtree:true});
  }
  const hasFields=()=>Array.from(document.querySelectorAll('input,textarea,select')).some(candidate);

  // ----- Learn from what you type by hand -----
  const offeredSelectors=new Set();
  function profileKeyForValue(value){
    const v=String(value||'').trim();if(v.length<3)return null;const hits=new Set();
    for(const [key,pair] of Object.entries(state.profile||{}))for(const lang of ['en','bn']){const saved=String(pair?.[lang]??'').trim();if(saved&&S.looseEqual(saved,v))hits.add(key);}
    return hits.size===1?[...hits][0]:null;
  }
  document.addEventListener('change',event=>{
    if(!event.isTrusted||fromSafi(event)||state.settings?.learn===false||state.enabled===false)return;
    const el=event.target;if(!candidate(el)||el.type==='radio')return;
    const known=state.fields.find(item=>item.el===el);if(known&&(known.key||known.learned||known.ignored))return;
    const value=el.tagName==='SELECT'?(el.selectedOptions[0]?.textContent||''):el.value,key=profileKeyForValue(value),selector=selectorOf(el);
    if(!key||!selector||offeredSelectors.has(selector))return;offeredSelectors.add(selector);
    toast(`You typed your ${labelOf(key)} in "${labelsFor(el)[0]||el.name||el.id}". Remember this field for this page?`,{label:'Remember',run:()=>saveMapping({selector},key)},14000);
  },true);

  // ----- Tracked sites: Auto Fill by itself (only when the page script was registered for a tracked site) -----
  let autoRunDone=false;
  async function maybeAutoRun(){
    if(autoRunDone||!globalThis.__SAFI_AUTORUN__||state.settings?.autoRun===false||state.enabled===false)return;
    if(!(state.trackedApps||[]).some(a=>a.origin===location.origin&&location.pathname.startsWith(a.path)))return;
    autoRunDone=true;
    const t0=Date.now();while(Date.now()-t0<12000&&!hasFields())await wait(500);
    if(!hasFields())return;
    await wait(900);await runAuto();
  }

  // ----- After submitting: offer to save the application ID -----
  const ID_PATTERN=/(?:application|applicant|tracking|reference|registration|আবেদন|ট্র্যাকিং)\s*(?:id|no\.?|number|নং|নম্বর|আইডি)\s*[:：\-–]?\s*([A-Za-z0-9][A-Za-z0-9\-\/]{5,24})/i;
  const SUCCESS_PATTERN=/success|submitted|thank you|received|সফল|জমা/i;
  let idOffered=false;
  function offerApplicationId(){
    if(idOffered||window!==window.top||state.settings?.captureId===false||state.enabled===false)return;
    const body=String(document.body?.innerText||'').slice(0,20000);
    if(!SUCCESS_PATTERN.test(body))return;
    const m=body.match(ID_PATTERN);if(!m||!/\d/.test(m[1]))return;
    idOffered=true;const applicationId=m[1];
    toast(`Application ID ${applicationId} found. Save it to your Command Center?`,{label:'Save',run:async()=>{const r=await sendBg({type:'CAPTURE_APPLICATION',applicationId,url:location.href,title:document.title,host:location.hostname});toast(r?.ok?(r.created?'Saved as a new submitted application.':'Application ID added to your tracker.'):(r?.error||'Could not save.'));}},20000);
  }

  async function load(){
    const response=await sendBg({type:'GET_STATE'});
    if(response?.ok)state=Object.assign(state,response);
    state.settings=Object.assign({},DEFAULT_UI_SETTINGS,state.settings);
    state.fields=collect();
  }
  const FRAME_TYPES=['FULL_SCAN','AUTO_FILL','FILL_READY','GET_DIAGNOSTICS','FINAL_CHECK','UNDO_LAST_FILL'];
  const SAFI_TYPES=new Set(['PING','SET_ENABLED','SETTINGS_CHANGED','TOGGLE_PANEL',...FRAME_TYPES]);
  chrome.runtime.onMessage.addListener((message,_sender,reply)=>{
    const type=message?.type,isTop=window===window.top;
    if(!SAFI_TYPES.has(type))return false;
    const hasFields=()=>Array.from(document.querySelectorAll('input,textarea,select')).some(candidate);
    const relevant=()=>type==='UNDO_LAST_FILL'?undoStack.length>0:hasFields();
    // Frames with nothing to do stay silent so the frame that holds the form answers the popup.
    if(FRAME_TYPES.includes(type)&&!isTop&&!relevant())return false;
    (async()=>{
      if(FRAME_TYPES.includes(type)&&isTop&&!relevant())await wait(450);
      if(type==='PING')return reply({ok:true});
      if(type==='SET_ENABLED'||type==='SETTINGS_CHANGED'){await load();if(state.enabled===false)hideSuggestion();if(state.open)render();else applyHighlights();return reply({ok:true,enabled:state.enabled!==false});}
      if(type==='TOGGLE_PANEL'){await load();state.armed=true;state.open=!state.open;if(state.open)render();else closePanel();return reply({ok:true,open:state.open});}
      if(type==='FULL_SCAN'){await load();const result=await fullScan();state.open=true;render();return reply({ok:true,summary:result,readiness:readiness(),adapter:adapterName(),open:true});}
      if(type==='AUTO_FILL'){
        await load();
        if(state.enabled===false)return reply({ok:false,error:'Autofill is disabled in extension settings.'});
        const run=await runAuto();
        return reply({ok:true,summary:summary(),readiness:readiness(),adapter:adapterName(),issues:run?.issues??finalCheck().length});
      }
      if(type==='FILL_READY'){
        await load();state.armed=true;
        if(state.enabled===false)return reply({ok:false,error:'Inline autofill is disabled in extension settings. Enable it to fill verified fields.'});
        state.open=true;await runFill();
        return reply({ok:true,summary:summary(),readiness:readiness(),issues:finalCheck().length});
      }
      if(type==='UNDO_LAST_FILL'){const result=undoLastFill();if(result.ok)toast(`Undone: restored ${result.restored} field(s).`);return reply(result);}
      if(type==='FINAL_CHECK'){await load();const issues=await runFinalCheck();return reply({ok:true,issues:issues.length,summary:summary(),readiness:readiness()});}
      if(type==='GET_DIAGNOSTICS'){await load();return reply({ok:true,summary:summary(),readiness:readiness(),adapter:adapterName(),url:location.origin+location.pathname,host:location.hostname,issues:finalCheck().length});}
      return reply({ok:false,error:'Unknown request'});
    })().catch(error=>reply({ok:false,error:error.message}));
    return true;
  });
  load().then(()=>{state.armed=true;watchDom();maybeAutoRun();setTimeout(offerApplicationId,2500);setTimeout(offerApplicationId,7000);}).catch(()=>{});
})();
