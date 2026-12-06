import React from 'react';

import { CodeOutlined, DataObjectOutlined, EditOutlined, PreviewOutlined } from '@mui/icons-material';
import { Tab, Tabs, Tooltip } from '@mui/material';

import { setSelectedMainTab, useReadOnly, useSelectedMainTab } from '../../documents/editor/EditorContext';

export default function MainTabsGroup() {
  const readOnly = useReadOnly();
  const tab = useSelectedMainTab();
  const selectedMainTab = readOnly && tab === 'editor' ? 'preview' : tab;
  const handleChange = (_: unknown, v: unknown) => {
    switch (v) {
      case 'json':
      case 'preview':
      case 'editor':
      case 'html':
        setSelectedMainTab(v);
        return;
      default:
        setSelectedMainTab('editor');
    }
  };

  return (
    <Tabs value={selectedMainTab} onChange={handleChange}>
      {!readOnly ? (
        <Tab
          value="editor"
          label={
            <Tooltip title="Edit">
              <EditOutlined fontSize="small" />
            </Tooltip>
          }
        />
      ) : null}
      <Tab
        value="preview"
        label={
          <Tooltip title="Preview">
            <PreviewOutlined fontSize="small" />
          </Tooltip>
        }
      />
      <Tab
        value="html"
        label={
          <Tooltip title="HTML output">
            <CodeOutlined fontSize="small" />
          </Tooltip>
        }
      />
      <Tab
        value="json"
        label={
          <Tooltip title="JSON output">
            <DataObjectOutlined fontSize="small" />
          </Tooltip>
        }
      />
    </Tabs>
  );
}
