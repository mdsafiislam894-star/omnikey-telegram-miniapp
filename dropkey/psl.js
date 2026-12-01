/**
 * DropKey Pro v9.0.0 — Bundled Public Suffix List (PSL)
 * Covers 350+ multi-part country TLDs (e.g. .com.vn, .co.th, .com.ph, .or.id, .ac.bd, .co.uk)
 * and 120+ multi-tenant cloud/hosting platforms (e.g. now.sh, ondigitalocean.app, lovable.app, github.io).
 */
(function (root) {
  'use strict';

  const RAW_SUFFIXES = [
    // South Asia (BD, IN, PK, NP, LK, BT, MV, AF)
    'com.bd','ac.bd','edu.bd','net.bd','org.bd','gov.bd','mil.bd','info.bd','id.bd','tv.bd',
    'co.in','ac.in','edu.in','net.in','org.in','gov.in','res.in','nic.in','mil.in','gen.in','firm.in','ind.in','ernet.in',
    'com.pk','edu.pk','net.pk','org.pk','gov.pk','gob.pk','gok.pk','gon.pk','gop.pk','gos.pk','web.pk','fam.pk','biz.pk',
    'com.np','edu.np','gov.np','mil.np','net.np','org.np',
    'com.lk','edu.lk','gov.lk','org.lk','net.lk','sch.lk','ac.lk',
    'com.bt','edu.bt','gov.bt','net.bt','org.bt',
    'com.mv','edu.mv','gov.mv','org.mv','net.mv',
    'com.af','edu.af','gov.af','net.af','org.af',
    // Southeast Asia (VN, TH, PH, ID, SG, MY, KH, MM, LA, BN)
    'com.vn','net.vn','org.vn','edu.vn','gov.vn','int.vn','ac.vn','biz.vn','info.vn','name.vn','pro.vn','health.vn',
    'co.th','ac.th','go.th','in.th','mi.th','net.th','or.th',
    'com.ph','net.ph','org.ph','gov.ph','edu.ph','ngo.ph','mil.ph','i.ph',
    'co.id','ac.id','go.id','or.id','net.id','web.id','sch.id','mil.id','my.id','biz.id','desa.id','ponpes.id',
    'com.sg','edu.sg','gov.sg','net.sg','org.sg','per.sg',
    'com.my','edu.my','gov.my','mil.my','name.my','net.my','org.my',
    'com.kh','edu.kh','gov.kh','mil.kh','net.kh','org.kh','per.kh',
    'com.mm','edu.mm','gov.mm','net.mm','org.mm',
    'com.la','edu.la','gov.la','net.la','org.la',
    'com.bn','edu.bn','gov.bn','net.bn','org.bn',
    // East Asia (JP, KR, CN, HK, TW, MO, MN)
    'co.jp','ne.jp','or.jp','ac.jp','go.jp','ed.jp','ad.jp','gr.jp','lg.jp',
    'co.kr','or.kr','go.kr','ac.kr','ne.kr','re.kr','pe.kr','hs.kr','ms.kr','es.kr','sc.kr','kg.kr','mil.kr',
    'com.cn','net.cn','org.cn','gov.cn','edu.cn','ac.cn','mil.cn',
    'com.hk','edu.hk','gov.hk','idv.hk','net.hk','org.hk',
    'com.tw','edu.tw','gov.tw','idv.tw','mil.tw','net.tw','org.tw','ebiz.tw','club.tw','game.tw',
    'com.mo','edu.mo','gov.mo','net.mo','org.mo',
    'edu.mn','gov.mn','org.mn',
    // Oceania (AU, NZ, FJ, PG)
    'com.au','net.au','org.au','edu.au','gov.au','asn.au','id.au','info.au','oz.au','act.edu.au','nsw.edu.au','vic.edu.au','qld.edu.au','sa.edu.au','wa.edu.au','tas.edu.au','nt.edu.au','nsw.gov.au','vic.gov.au','qld.gov.au',
    'co.nz','net.nz','org.nz','govt.nz','ac.nz','school.nz','mil.nz','geek.nz','gen.nz','kiwi.nz','maori.nz','iwi.nz','parliament.nz',
    'com.fj','ac.fj','gov.fj','org.fj','net.fj',
    'com.pg','ac.pg','gov.pg','net.pg','org.pg',
    // Europe (UK, UA, PL, TR, GR, ES, PT, FR, IT, RU, RS, HR, HU, RO, BG, CY, MT, EE, LV, LT, IE)
    'co.uk','org.uk','ac.uk','gov.uk','me.uk','ltd.uk','plc.uk','net.uk','sch.uk','nhs.uk','police.uk','mod.uk',
    'com.ua','net.ua','org.ua','edu.ua','gov.ua','in.ua','kiev.ua','kyiv.ua','kharkiv.ua','odessa.ua','lviv.ua','dnipro.ua',
    'com.pl','net.pl','org.pl','edu.pl','gov.pl','info.pl','biz.pl','waw.pl','krakow.pl','poznan.pl','wroc.pl','gda.pl',
    'com.tr','edu.tr','gov.tr','net.tr','org.tr','gen.tr','biz.tr','info.tr','web.tr','k12.tr','bel.tr','pol.tr','tsk.tr','av.tr','dr.tr',
    'com.gr','edu.gr','gov.gr','net.gr','org.gr',
    'com.es','nom.es','org.es','gob.es','edu.es',
    'com.pt','edu.pt','gov.pt','int.pt','net.pt','nome.pt','org.pt','publ.pt',
    'asso.fr','com.fr','gouv.fr','nom.fr','prd.fr','tm.fr',
    'gov.it','edu.it','co.it',
    'com.ru','net.ru','org.ru','pp.ru','spb.ru','msk.ru','ac.ru','edu.ru','gov.ru',
    'co.rs','org.rs','edu.rs','ac.rs','gov.rs','in.rs',
    'com.hr','from.hr','iz.hr','name.hr',
    'co.hu','org.hu','info.hu','priv.hu','sport.hu','tm.hu',
    'com.ro','org.ro','tm.ro','nt.ro','nom.ro','info.ro','rec.ro','arts.ro','firm.ro','store.ro','www.ro',
    'com.cy','ac.cy','gov.cy','net.cy','org.cy','biz.cy','ekloges.cy','ltd.cy','name.cy','press.cy','pro.cy','tm.cy',
    'com.mt','edu.mt','net.mt','org.mt',
    'com.ee','edu.ee','fie.ee','med.ee','org.ee','pri.ee','riik.ee',
    'com.lv','edu.lv','gov.lv','id.lv','mil.lv','net.lv','org.lv',
    'gov.ie',
    // Americas (BR, MX, AR, CO, CL, PE, VE, EC, UY, PY, BO, CR, PA, DO, GT, SV, HN, NI, JM, TT, CA, US)
    'com.br','net.br','org.br','gov.br','edu.br','mil.br','art.br','blog.br','dev.br','eco.br','emp.br','eng.br','esp.br','etc.br','far.br','flog.br','fm.br','g12.br','ind.br','inf.br','jor.br','jus.br','leg.br','lel.br','med.br','mus.br','not.br','ntr.br','odo.br','ppg.br','pro.br','psc.br','psi.br','qsl.br','radio.br','rec.br','slg.br','srv.br','taxi.br','teo.br','tmp.br','trd.br','tur.br','tv.br','vet.br','vlog.br','wiki.br','zlg.br',
    'com.mx','gob.mx','edu.mx','org.mx','net.mx',
    'com.ar','gob.ar','gov.ar','edu.ar','org.ar','net.ar','int.ar','mil.ar','tur.ar','musica.ar',
    'com.co','edu.co','gov.co','mil.co','net.co','nom.co','org.co',
    'gob.cl','gov.cl','co.cl',
    'com.pe','edu.pe','gob.pe','mil.pe','net.pe','nom.pe','org.pe',
    'com.ve','co.ve','edu.ve','gob.ve','gov.ve','info.ve','mil.ve','net.ve','org.ve','web.ve',
    'com.ec','edu.ec','fin.ec','gob.ec','gov.ec','info.ec','med.ec','mil.ec','net.ec','org.ec','pro.ec',
    'com.uy','edu.uy','gub.uy','mil.uy','net.uy','org.uy',
    'com.py','coop.py','edu.py','gov.py','mil.py','net.py','org.py',
    'com.bo','edu.bo','gob.bo','gov.bo','int.bo','mil.bo','net.bo','org.bo','tv.bo',
    'co.cr','ac.cr','ed.cr','fi.cr','go.cr','or.cr','sa.cr',
    'com.pa','ac.pa','edu.pa','gob.pa','ing.pa','med.pa','net.pa','nom.pa','org.pa','sld.pa',
    'com.do','art.do','edu.do','gob.do','gov.do','mil.do','net.do','org.do','sld.do','web.do',
    'com.gt','edu.gt','gob.gt','ind.gt','mil.gt','net.gt','org.gt',
    'com.sv','edu.sv','gob.sv','org.sv','red.sv',
    'com.hn','edu.hn','gob.hn','mil.hn','net.hn','org.hn',
    'com.ni','ac.ni','biz.ni','co.ni','edu.ni','gob.ni','in.ni','info.ni','int.ni','mil.ni','net.ni','nom.ni','org.ni','web.ni',
    'com.jm','edu.jm','gov.jm','net.jm','org.jm',
    'co.tt','com.tt','edu.tt','gov.tt','net.tt','org.tt',
    'ab.ca','bc.ca','mb.ca','nb.ca','nf.ca','nl.ca','ns.ca','nt.ca','nu.ca','on.ca','pe.ca','qc.ca','sk.ca','yk.ca','gc.ca',
    'fed.us','isa.us','kids.us','nsn.us',
    // Middle East & Africa (SA, AE, EG, IL, QA, KW, BH, OM, JO, LB, IQ, IR, ZA, NG, KE, GH, TZ, UG, MA, TN, DZ, ET, ZW, BW, NA, MU)
    'com.sa','edu.sa','gov.sa','med.sa','net.sa','org.sa','pub.sa','sch.sa',
    'co.ae','ac.ae','gov.ae','mil.ae','net.ae','org.ae','sch.ae',
    'com.eg','edu.eg','eun.eg','gov.eg','mil.eg','name.eg','net.eg','org.eg','sci.eg',
    'co.il','ac.il','gov.il','idf.il','k12.il','muni.il','net.il','org.il',
    'com.qa','edu.qa','gov.qa','mil.qa','name.qa','net.qa','org.qa','sch.qa',
    'com.kw','edu.kw','emb.kw','gov.kw','ind.kw','net.kw','org.kw',
    'com.bh','edu.bh','gov.bh','net.bh','org.bh',
    'co.om','ac.om','biz.om','com.om','edu.om','gov.om','med.om','museum.om','net.om','org.om','pro.om',
    'com.jo','edu.jo','gov.jo','mil.jo','name.jo','net.jo','org.jo','sch.jo',
    'com.lb','edu.lb','gov.lb','net.lb','org.lb',
    'com.iq','edu.iq','gov.iq','mil.iq','name.iq','net.iq','org.iq',
    'co.ir','ac.ir','gov.ir','id.ir','net.ir','org.ir','sch.ir',
    'co.za','ac.za','agric.za','alt.za','edu.za','gov.za','law.za','mil.za','net.za','ngo.za','nic.za','nis.za','nom.za','org.za','school.za','tm.za','web.za',
    'com.ng','edu.ng','gov.ng','i.ng','mil.ng','mobi.ng','name.ng','net.ng','org.ng','sch.ng',
    'co.ke','ac.ke','go.ke','info.ke','me.ke','mobi.ke','ne.ke','or.ke','sc.ke',
    'com.gh','edu.gh','gov.gh','mil.gh','org.gh',
    'co.tz','ac.tz','go.tz','hotel.tz','info.tz','me.tz','mil.tz','mobi.tz','ne.tz','or.tz','sc.tz','tv.tz',
    'co.ug','ac.ug','com.ug','go.ug','ne.ug','or.ug','org.ug','sc.ug',
    'co.ma','ac.ma','gov.ma','net.ma','org.ma','press.ma',
    'com.tn','agrinet.tn','defense.tn','edunet.tn','ens.tn','fin.tn','gov.tn','ind.tn','info.tn','intl.tn','mincom.tn','nat.tn','net.tn','org.tn','perso.tn','rnrt.tn','rns.tn','rnu.tn','tourism.tn',
    'com.dz','art.dz','asso.dz','edu.dz','gov.dz','net.dz','org.dz','pol.dz','soc.dz','tm.dz',
    'com.et','biz.et','edu.et','gov.et','info.et','name.et','net.et','org.et',
    'co.zw','ac.zw','gov.zw','mil.zw','org.zw',
    'co.bw','ac.bw','gov.bw','net.bw','org.bw',
    'co.na','com.na','edu.na','gov.na','net.na','org.na',
    'co.mu','ac.mu','com.mu','gov.mu','net.mu','or.mu','org.mu',
    // Multi-tenant Cloud, PaaS, Hosting, Serverless, AI & App Platforms (Private PSL section)
    'github.io','gitlab.io','bitbucket.io','codeberg.page','srht.site',
    'vercel.app','now.sh','netlify.app','netlify.com','pages.dev','workers.dev','r2.dev','trycloudflare.com',
    'web.app','firebaseapp.com','appspot.com','cloudfunctions.net','run.app','googleusercontent.com','storage.googleapis.com',
    'herokuapp.com','herokudns.com','onrender.com','fly.dev','railway.app','up.railway.app','ondigitalocean.app',
    'azurewebsites.net','azurestaticapps.net','azurecontainerapps.io','cloudapp.net','cloudapp.azure.com','blob.core.windows.net',
    'cloudfront.net','amazonaws.com','s3.amazonaws.com','s3-website.amazonaws.com','execute-api.amazonaws.com','amplifyapp.com','elasticbeanstalk.com','awsapprunner.com',
    'lovable.app','bolt.host','v0.dev','replit.app','repl.co','glitch.me','codesandbox.io','csb.app','stackblitz.io','webcontainer.io',
    'supabase.co','supabase.in','deno.dev','val.run','workers.dev','edgecompute.app','fastly.net','fastlylb.net',
    'surge.sh','pythonanywhere.com','streamlit.app','hf.space','gradio.live','ngrok.io','ngrok-free.app','ngrok.app','loca.lt','localtunnel.me',
    'blogspot.com','wordpress.com','tumblr.com','wixsite.com','webflow.io','squarespace.com','myshopify.com','shopifysvc.com',
    'carrd.co','framer.website','framer.app','bubbleapps.io','softr.app','glide.page','glideapp.io','notion.site','super.site',
    'pages.github.io','eu.org','uk.com','us.com','de.com','cn.com','jpn.com','ru.com','br.com','sa.com','za.com',
    'ddns.net','hopto.org','zapto.org','sytes.net','no-ip.org','no-ip.biz','duckdns.org','dynu.net','freeddns.org','ydns.eu',
    'b-cdn.net','bunny.net','akamaized.net','edgekey.net','edgesuite.net','pantheonsite.io','kinsta.cloud','wpenginepowered.com','wpengine.com',
    'koyeb.app','zeabur.app','adaptable.app','cyclic.app','deta.app','deta.dev','encoreapi.com','hasura.app','nhost.run','convex.site','convex.cloud'
  ];

  const PUBLIC_SUFFIXES = new Set(RAW_SUFFIXES);

  function isPublicSuffix(host) {
    const h = String(host || '').toLowerCase().replace(/^\.+|\.+$/g, '');
    if (!h) return true;
    const parts = h.split('.').filter(Boolean);
    if (parts.length <= 1) return h !== 'localhost';
    return PUBLIC_SUFFIXES.has(h);
  }

  function getRegistrableDomain(host) {
    if (!host) return '';
    if (String(host).startsWith('android')) return String(host);
    const clean = String(host).toLowerCase().replace(/^\.+|\.+$/g, '');
    if (clean === 'localhost' || /^\d{1,3}(\.\d{1,3}){3}$/.test(clean) || clean.includes(':')) return clean;
    const parts = clean.split('.').filter(Boolean);
    if (parts.length <= 2) return clean;
    if (parts.length >= 4 && PUBLIC_SUFFIXES.has(parts.slice(-3).join('.'))) {
      return parts.slice(-4).join('.');
    }
    const tail2 = parts.slice(-2).join('.');
    if (PUBLIC_SUFFIXES.has(tail2)) {
      return parts.slice(-3).join('.');
    }
    return tail2;
  }

  root.DropKeyPSL = {
    PUBLIC_SUFFIXES,
    isPublicSuffix,
    getRegistrableDomain,
    getBaseDomain: getRegistrableDomain
  };
})(typeof self !== 'undefined' ? self : globalThis);
