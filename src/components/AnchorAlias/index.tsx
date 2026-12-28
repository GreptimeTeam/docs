import React from 'react';
import useBrokenLinks from '@docusaurus/useBrokenLinks';

type AnchorAliasProps = {
  id: string;
};

export default function AnchorAlias({id}: AnchorAliasProps) {
  useBrokenLinks().collectAnchor(id);

  return (
    <span
      id={id}
      aria-hidden="true"
      // Same offset as Docusaurus headings, so the sticky navbar does not cover the target.
      style={{scrollMarginTop: 'calc(var(--ifm-navbar-height) + 0.5rem)'}}
    />
  );
}
