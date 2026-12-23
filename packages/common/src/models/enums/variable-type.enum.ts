import { EnumType } from '@opra/common';

export enum VariableType {
  String = 'string',
  Secret = 'secret',
  Number = 'number',
  /** A whole number: a fraction is refused, not rounded */
  Integer = 'integer',
  BigInt = 'bigint',
  Boolean = 'boolean',
  Nested = 'nested',
  Enum = 'enum',
}

EnumType(VariableType, {
  name: 'VariableType',
  description: 'Data type of the variable',
});
