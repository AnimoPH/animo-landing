(function(){
  var vp=document.getElementById('vp');if(!vp)return;
  var scs=[].slice.call(vp.querySelectorAll('.sc')),tabs=[].slice.call(document.querySelectorAll('.tabs button'));
  var show_=vp.closest('.show');
  var reduced=matchMedia('(prefers-reduced-motion: reduce)').matches,cur=0,timer=null;
  function scroll(i){
    var im=scs[i].querySelector('img');im.style.transition='none';im.style.transform='translateY(0)';
    var d=im.offsetHeight-vp.clientHeight;if(d<=0||reduced)return;
    requestAnimationFrame(function(){requestAnimationFrame(function(){
      im.style.transition='transform '+Math.max(3,d/55)+'s ease-in-out .9s';im.style.transform='translateY(-'+d+'px)';
    });});
  }
  function show(i){
    cur=(i+scs.length)%scs.length;
    scs.forEach(function(s,k){s.classList.toggle('on',k===cur)});
    tabs.forEach(function(t,k){t.setAttribute('aria-selected',k===cur)});
    scroll(cur);
  }
  function halt(){clearInterval(timer);show_.classList.remove('playing');}
  function play(){
    halt();if(reduced)return;
    void show_.offsetWidth;show_.classList.add('playing');
    timer=setInterval(function(){show(cur+1)},8500);
  }
  tabs.forEach(function(t,k){t.addEventListener('click',function(){show(k);play()})});
  var x0=null;
  vp.addEventListener('touchstart',function(e){x0=e.touches[0].clientX},{passive:true});
  vp.addEventListener('touchend',function(e){if(x0===null)return;var dx=e.changedTouches[0].clientX-x0;x0=null;if(Math.abs(dx)>40){show(cur+(dx<0?1:-1));play()}});
  var seen=false;
  new IntersectionObserver(function(en){if(en[0].isIntersecting){if(!seen){seen=true;scroll(0)}play()}else{halt()}},{threshold:.5}).observe(vp);
})();
