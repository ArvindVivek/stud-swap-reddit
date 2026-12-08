// Stud Swap: the drawings. The mark sunk into each stud, the cross, the two key pictures, the pointer, and the
// addresses of the brick pictures. In the browser it is the global StudArt.
(function (root) {
  'use strict';
  // One mark a color, each in a 24 px box, so that color is never the only sign:
  // red a triangle, yellow a star, blue a ring, green a square, purple a bar.
  var SHAPES = [
    '<path d="M12 4.2 20.6 19.2H3.4z" stroke-width="2.6" stroke-linejoin="round"/>',
    '<path d="M12 2.4 14.59 8.84 21.51 9.31 16.18 13.76 17.88 20.49 12 16.8 6.12 20.49 7.82 13.76 2.49 9.31 9.41 8.84z" stroke-width="1.5" stroke-linejoin="round"/>',
    '<circle cx="12" cy="12" r="6.7" fill="none" stroke-width="5"/>',
    '<rect x="4.2" y="4.2" width="15.6" height="15.6" rx="2.6" stroke-width="0"/>',
    '<rect x="2.2" y="7.8" width="19.6" height="8.4" rx="3.6" stroke-width="0"/>'
  ];
  // A mark is drawn twice: a pale lip a little lower, then the dark recess over it, so it reads as sunk into the plastic.
  function mark(color) {
    var shape = '<g fill="currentColor" stroke="currentColor">' + SHAPES[color] + '</g>';
    return '<svg class="mk" viewBox="0 0 24 24" aria-hidden="true"><g class="lip" transform="translate(0 1.4)">' + shape + '</g><g class="pit">' + shape + '</g></svg>';
  }
  var CROSS = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 6l8 8M14 6l-8 8" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round"/></svg>';
  // What goes inside a stud: the collar when it is glued, the side wall, the top with its mark, and the cross.
  function stud(color, glued) {
    return (glued ? '<span class="collar"></span>' : '') + '<span class="disc"></span><span class="cap">' + mark(color) + '</span><span class="x">' + CROSS + '</span>';
  }
  var SPEAKER = '<path d="M4 10.5h4.6l6-5v17l-6-5H4z" fill="currentColor"/>';
  var SOUND_ON = '<svg viewBox="0 0 28 28" aria-hidden="true">' + SPEAKER +
    '<path d="M18.6 9.6a6.3 6.3 0 010 8.8M21.8 6.5a10.6 10.6 0 010 15" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>';
  var SOUND_OFF = '<svg viewBox="0 0 28 28" aria-hidden="true">' + SPEAKER +
    '<path d="M18.6 10.6l6.4 6.8M25 10.6l-6.4 6.8" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>';
  // The pointer of the tutorial: a yellow arrow plate with two studs on it. Its tip is 12 across and 4 down.
  var HAND = '<svg viewBox="0 0 56 56" aria-hidden="true">' +
    '<path d="M12 4v37l9.2-8.4L27.6 48l7.6-3.3-6.4-15.2H41z" fill="#FFCC2F" stroke="#1D2B45" stroke-width="3" stroke-linejoin="round"/>' +
    '<path d="M15.4 11.5v21" fill="none" stroke="#FFE98F" stroke-width="2.6" stroke-linecap="round"/>' +
    '<circle cx="21.2" cy="22.6" r="2.7" fill="#E2931A"/><circle cx="26.6" cy="36.4" r="2.7" fill="#E2931A"/></svg>';
  var DIR = '/assets/art/toy-bricks/';
  root.StudArt = {
    mark: mark, stud: stud, soundOn: SOUND_ON, soundOff: SOUND_OFF, hand: HAND,
    // square pictures for the rain, which is drawn in squares
    rain: ['red-high-2.png', 'yellow-high-2.png', 'blue-high-2.png', 'green-high-2.png'].map(function (f) { return DIR + f; }),
    // the wall of the win, in the order the bricks drop: the picture, how many studs wide, how far in from the left in studs,
    // and which course it lies in, counted from the bottom
    tower: [['blue-medium-6.png', 6, 0, 0], ['red-medium-4.png', 4, 6, 0], ['yellow-medium-4.png', 4, 1, 1], ['green-medium-2.png', 2, 5, 1],
      ['blue-medium-2.png', 2, 7, 1], ['red-medium-2.png', 2, 2, 2], ['yellow-medium-1.png', 1, 4, 2], ['yellow-medium-2.png', 2, 5, 2]].map(function (b) {
      return { src: DIR + b[0], wide: b[1], left: b[2], course: b[3] };
    })
  };
})(window);
