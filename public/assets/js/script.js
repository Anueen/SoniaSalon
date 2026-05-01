const menuBtn = document.getElementById('menuBtn');
const mobileOverlay = document.getElementById('mobileOverlay');

menuBtn.addEventListener('click', () => {
    // Toggle the X animation
    menuBtn.classList.toggle('active');

    // Toggle the menu slide
    mobileOverlay.classList.toggle('is-open');

    // Prevent background scrolling
    if (mobileOverlay.classList.contains('is-open')) {
        document.body.style.overflow = 'hidden';
    } else {
        document.body.style.overflow = '';
    }
});

// Close menu if a link is clicked
const navLinks = document.querySelectorAll('.mobile-nav-list a');
navLinks.forEach(link => {
    link.addEventListener('click', () => {
        menuBtn.classList.remove('active');
        mobileOverlay.classList.remove('is-open');
        document.body.style.overflow = '';
    });
});
// Function to handle scroll animations
const observerOptions = {
    threshold: 0.2
};

const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
        if (entry.isIntersecting) {
            entry.target.classList.add('visible');
        }
    });
}, observerOptions);

document.querySelectorAll('.animate-on-scroll').forEach(element => {
    observer.observe(element);
});

window.addEventListener('load', () => {
    setTimeout(() => {
        document.getElementById('loader-wrapper').classList.add('loader-hidden');
    }, 1000); // 1 second delay to let the user see the beautiful logo
});