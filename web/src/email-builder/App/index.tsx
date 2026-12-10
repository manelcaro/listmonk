import { Stack, useTheme } from '@mui/material';
import React, { useEffect, useRef } from 'react';

import { TEditorConfiguration } from '../documents/editor/core';
import { setDocument, subscribeDocument, useInspectorDrawerOpen, useReadOnly, useSamplesDrawerOpen } from '../documents/editor/EditorContext';
import { renderHtmlWithMeta } from '../utils';
import InspectorDrawer, { INSPECTOR_DRAWER_WIDTH } from './InspectorDrawer';
import TemplatePanel from './TemplatePanel';

export const DEFAULT_SOURCE: TEditorConfiguration = {
  "root": {
    "type": "EmailLayout",
    "data": {}
  }
}

function useDrawerTransition(cssProperty: 'margin-left' | 'margin-right', open: boolean) {
  const { transitions } = useTheme();
  return transitions.create(cssProperty, {
    easing: !open ? transitions.easing.sharp : transitions.easing.easeOut,
    duration: !open ? transitions.duration.leavingScreen : transitions.duration.enteringScreen,
  });
}

export interface AppProps {
  // Initial configuration to load. Optional.
  data?: TEditorConfiguration,
  // Callback for any change in document. Optional.
  onChange?: (json: TEditorConfiguration, html: String) => void,
  // Optional height for the Stack component.
  height?: string,
}

export default function App(props: AppProps) {
  const readOnly = useReadOnly();
  const inspectorDrawerOpen = useInspectorDrawerOpen() && !readOnly;
  const samplesDrawerOpen = useSamplesDrawerOpen();

  const marginLeftTransition = useDrawerTransition('margin-left', samplesDrawerOpen);
  const marginRightTransition = useDrawerTransition('margin-right', inspectorDrawerOpen);

  // The document is loaded by EmailBuilder before this renders. Writing it here, on every
  // render, notifies the form and paints this component again.
  const dataKey = props.data && Object.keys(props.data).length > 0 ? JSON.stringify(props.data) : '';
  useEffect(() => {
    if (!dataKey) return;
    setDocument(JSON.parse(dataKey));
  }, [dataKey]);

  const onChangeRef = useRef(props.onChange);
  onChangeRef.current = props.onChange;
  useEffect(() => subscribeDocument((document) => {
    onChangeRef.current?.(
      document,
      renderHtmlWithMeta(document, { rootBlockId: 'root', outlook: Boolean(document.root?.data?.outlook) })
    );
  }), []);

  return (
    <>
      {!readOnly ? <InspectorDrawer /> : null}

      <Stack
        sx={{
          marginRight: inspectorDrawerOpen ? `${INSPECTOR_DRAWER_WIDTH}px` : 0,
          transition: [marginLeftTransition, marginRightTransition].join(', '),
          height: props.height ? props.height : 'auto',
        }}
      >
        <TemplatePanel />
      </Stack>
    </>
  );
}
