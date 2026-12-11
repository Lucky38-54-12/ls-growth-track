// Mobile menu toggle
const menuToggle = document.getElementById('menuToggle');
const navMobile = document.getElementById('navMobile');

menuToggle.addEventListener('click', () => {
  navMobile.classList.toggle('open');
});

navMobile.querySelectorAll('a').forEach(link => {
  link.addEventListener('click', () => navMobile.classList.remove('open'));
});

// Quote form submission (Formspree) — applies to both the page form and the popup modal form
document.querySelectorAll('.quote-form').forEach(form => {
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const submitBtn = form.querySelector('.form-submit');
    const formNote = form.querySelector('.form-note');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Sending...';

    try {
      const response = await fetch(form.action, {
        method: 'POST',
        body: new FormData(form),
        headers: { 'Accept': 'application/json' }
      });

      if (response.ok) {
        formNote.textContent = "Thanks! We've received your request and will be in touch shortly.";
        formNote.className = 'form-note success';
        form.reset();
      } else {
        throw new Error('Submission failed');
      }
    } catch (err) {
      formNote.textContent = 'Something went wrong. Please call 020 4185 7160 or email us directly.';
      formNote.className = 'form-note error';
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Send Quote Request';
    }
  });
});

// Quote modal (popup)
const quoteModalOverlay = document.getElementById('quoteModalOverlay');
const quoteModalClose = document.getElementById('quoteModalClose');

function openQuoteModal() {
  quoteModalOverlay.classList.add('open');
  document.body.style.overflow = 'hidden';
}

function closeQuoteModal() {
  quoteModalOverlay.classList.remove('open');
  document.body.style.overflow = '';
}

document.querySelectorAll('.quote-trigger').forEach(trigger => {
  trigger.addEventListener('click', (e) => {
    e.preventDefault();
    openQuoteModal();
  });
});

quoteModalClose.addEventListener('click', closeQuoteModal);
quoteModalOverlay.addEventListener('click', (e) => {
  if (e.target === quoteModalOverlay) closeQuoteModal();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && quoteModalOverlay.classList.contains('open')) closeQuoteModal();
});

// Reviews slider
const reviewTrack = document.getElementById('reviewTrack');
const reviewPrev = document.getElementById('reviewPrev');
const reviewNext = document.getElementById('reviewNext');
const reviewDotsWrap = document.getElementById('reviewDots');

if (reviewTrack) {
  const slides = reviewTrack.children;
  let current = 0;

  for (let i = 0; i < slides.length; i++) {
    const dot = document.createElement('button');
    dot.className = 'review-dot' + (i === 0 ? ' active' : '');
    dot.addEventListener('click', () => goTo(i));
    reviewDotsWrap.appendChild(dot);
  }
  const dots = reviewDotsWrap.children;

  slides[0].classList.add('active');

  function goTo(index) {
    current = (index + slides.length) % slides.length;
    for (let i = 0; i < slides.length; i++) {
      slides[i].classList.toggle('active', i === current);
    }
    for (let i = 0; i < dots.length; i++) {
      dots[i].classList.toggle('active', i === current);
    }
  }

  reviewPrev.addEventListener('click', () => goTo(current - 1));
  reviewNext.addEventListener('click', () => goTo(current + 1));

  let autoplay = setInterval(() => goTo(current + 1), 6000);
  const slider = document.getElementById('reviewSlider');
  slider.addEventListener('mouseenter', () => clearInterval(autoplay));
  slider.addEventListener('mouseleave', () => {
    autoplay = setInterval(() => goTo(current + 1), 6000);
  });
}

// Footer year
const yearEl = document.getElementById('year');
if (yearEl) yearEl.textContent = new Date().getFullYear();
