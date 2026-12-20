import React from 'react';
import { Text, useInput } from 'ink';

interface TextInputProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (value: string) => void;
  placeholder?: string;
  focus?: boolean;
}

export const TextInput: React.FC<TextInputProps> = ({
  value,
  onChange,
  onSubmit,
  placeholder = '',
  focus = true,
}) => {
  useInput(
    (input, key) => {
      if (key.return) {
        onSubmit(value);
        return;
      }

      if (key.backspace || key.delete) {
        onChange(value.slice(0, -1));
        return;
      }

      if (key.ctrl || key.meta || key.escape || key.tab) {
        return;
      }

      if (key.upArrow || key.downArrow || key.leftArrow || key.rightArrow) {
        return;
      }

      if (input) {
        // Normalize newlines on multi-line paste into single spaces
        const clean = input.replace(/[\r\n]+/g, ' ');
        onChange(value + clean);
      }
    },
    { isActive: focus }
  );

  if (value.length === 0) {
    return (
      <Text>
        <Text inverse> </Text>
        <Text dimColor>{placeholder}</Text>
      </Text>
    );
  }

  return (
    <Text>
      {value}
      <Text inverse> </Text>
    </Text>
  );
};
