'use client'

import type { TextFieldClientComponent, Validate } from 'payload'

import { TextInput, useField } from '@payloadcms/ui'
import React, { useCallback } from 'react'

import { formatCodeAsTyped as formatAsTyped } from '@/lib/signupCode'

/** Text field for signup codes that shows the stored form as the admin types. */
export const SignupCodeField: TextFieldClientComponent = ({ field, path: pathFromProps, readOnly, validate }) => {
  const { admin: { description, placeholder } = {}, label, required } = field

  const memoizedValidate: Validate = useCallback(
    (value, options) =>
      typeof validate === 'function' ? validate(value, { ...options, required } as never) : true,
    [validate, required],
  )

  const {
    customComponents: { AfterInput, BeforeInput, Description, Error, Label } = {},
    disabled,
    path,
    setValue,
    showError,
    value,
  } = useField<string>({ potentiallyStalePath: pathFromProps, validate: memoizedValidate })

  return (
    <TextInput
      AfterInput={AfterInput}
      BeforeInput={BeforeInput}
      Description={Description}
      description={description}
      Error={Error}
      htmlAttributes={{ autoComplete: 'off' }}
      Label={Label}
      label={label}
      onChange={(e: React.ChangeEvent<HTMLInputElement>) => setValue(formatAsTyped(e.target.value))}
      path={path}
      placeholder={placeholder}
      readOnly={readOnly || disabled}
      required={required}
      showError={showError}
      value={value || ''}
    />
  )
}
