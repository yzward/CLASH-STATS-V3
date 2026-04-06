import * as React from 'react';

interface LogoProps {
  className?: string;
}

export const Logo: React.FC<LogoProps> = ({ className }) => {
  return (
    <svg 
      id="Layer_2" 
      data-name="Layer 2" 
      xmlns="http://www.w3.org/2000/svg" 
      viewBox="0 0 193.62 78.96"
      className={className}
    >
      <g id="Layer_1-2" data-name="Layer 1">
        <g>
          <path fill="#7c3aed" d="M124.15,22.77h16.23l-8.63,33.6h-16.23l8.63-33.6Z"/>
          <path fill="#7c3aed" d="M150.99,10.54h16.23l-11.77,45.83h-16.23l11.77-45.83Z"/>
          <path fill="#7c3aed" d="M177.39,0h16.23l-14.47,56.37h-16.23L177.39,0Z"/>
          <path fill="currentColor" d="M8.62,78.96L0,67.36,14.27,11.77,28.85.18h51.43l8.67,11.6-4.65,18.11h-15.91l2.66-10.35-2.56-3.43h-35.95l-4.32,3.43-10.29,40.07,2.56,3.43h35.95l4.32-3.43,2.66-10.35h15.91l-4.65,18.11-14.62,11.6H8.62ZM14.78,70.96h43.39l9.47-7.54,1.73-6.75-1.73,6.75-9.47,7.54H14.78l-5.81-7.82L21.22,15.42l9.83-7.82h43.06l5.86,7.82-1.75,6.81,1.75-6.81-5.86-7.82H31.05l-9.83,7.82-12.25,47.72,5.81,7.82Z"/>
          <path fill="currentColor" d="M86.34,78.96L106.56.18h15.93l-16.14,62.85h71.28l-4.09,15.93h-87.21ZM96.37,70.96h51.71-51.71l16.14-62.85-16.14,62.85Z"/>
        </g>
      </g>
    </svg>
  );
};
