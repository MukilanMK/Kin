import React, { useEffect, useRef } from 'react';

const CustomCursor = () => {
  const dotRef = useRef(null);

  useEffect(() => {
    // Prevent running on touch devices
    const isTouchDevice = window.matchMedia('(pointer: coarse)').matches;
    if (isTouchDevice) {
        return;
    }

    // Add global class to hide default cursor
    document.body.classList.add('hide-default-cursor');

    let mouseX = window.innerWidth / 2;
    let mouseY = window.innerHeight / 2;
    
    // We animate the dot scale directly so it can transition smoothly or instantly
    let dotScaleTarget = 1;
    let currentDotScale = 1;

    const onMouseMove = (e) => {
      mouseX = e.clientX;
      mouseY = e.clientY;
    };

    const onMouseOver = (e) => {
      const isClickable = e.target.closest('a, button, input, select, textarea, [role="button"], .cursor-pointer');
      dotScaleTarget = isClickable ? 2.5 : 1;
      
      if (isClickable) {
        dotRef.current?.classList.add('bg-[rgba(255,107,87,0.4)]');
        dotRef.current?.classList.remove('bg-[var(--color-pastel-accent)]');
      } else {
        dotRef.current?.classList.add('bg-[var(--color-pastel-accent)]');
        dotRef.current?.classList.remove('bg-[rgba(255,107,87,0.4)]');
      }
    };

    const animate = () => {
      // 0.15 for smooth, gentle scaling
      currentDotScale += (dotScaleTarget - currentDotScale) * 0.15;
      
      if (dotRef.current) {
        dotRef.current.style.transform = `translate3d(${mouseX}px, ${mouseY}px, 0) translate(-50%, -50%) scale(${currentDotScale})`;
      }
      
      animId = requestAnimationFrame(animate);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseover', onMouseOver);
    let animId = requestAnimationFrame(animate);

    return () => {
      document.body.classList.remove('hide-default-cursor');
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseover', onMouseOver);
      cancelAnimationFrame(animId);
    };
  }, []);

  return (
    <div 
      ref={dotRef}
      className="fixed top-0 left-0 w-4 h-4 bg-[var(--color-pastel-accent)] rounded-full pointer-events-none z-[9999] will-change-transform transition-colors duration-300 ease-in-out shadow-[0_4px_12px_rgba(255,107,87,0.3)]"
    />
  );
};

export default CustomCursor;
