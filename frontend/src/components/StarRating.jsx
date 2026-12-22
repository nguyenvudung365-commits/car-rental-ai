import React, { useState } from 'react';
import { FaStar, FaRegStar, FaStarHalfAlt } from 'react-icons/fa';

/**
 * Hiển thị số sao (value 0–5, cho phép nửa sao) hoặc chọn số sao khi có onChange.
 */
const StarRating = ({ value = 0, onChange, size = 16, label }) => {
  const [hover, setHover] = useState(0);
  const interactive = typeof onChange === 'function';
  const shown = interactive && hover ? hover : value;

  const icon = (i) => {
    if (shown >= i) return <FaStar />;
    if (!interactive && shown >= i - 0.5) return <FaStarHalfAlt />;
    return <FaRegStar />;
  };

  if (!interactive) {
    return (
      <span className="stars" style={{ fontSize: size }} role="img" aria-label={label || `${Number(value).toFixed(1)} trên 5 sao`}>
        {[1, 2, 3, 4, 5].map((i) => <span key={i} aria-hidden="true">{icon(i)}</span>)}
      </span>
    );
  }

  return (
    <span className="stars stars-input" style={{ fontSize: size }} role="radiogroup" aria-label={label || 'Chọn số sao'}
      onMouseLeave={() => setHover(0)}>
      {[1, 2, 3, 4, 5].map((i) => (
        <button key={i} type="button" role="radio" aria-checked={value === i} aria-label={`${i} sao`}
          tabIndex={i === (value || 1) ? 0 : -1}
          onMouseEnter={() => setHover(i)} onBlur={() => setHover(0)}
          onKeyDown={e => {
            const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
            if (!step) return;
            e.preventDefault();
            const next = (i - 1 + step + 5) % 5;
            e.currentTarget.parentElement.children[next].focus();
            onChange(next + 1);
          }}
          onClick={() => onChange(i)}>
          {icon(i)}
        </button>
      ))}
    </span>
  );
};

export default StarRating;
