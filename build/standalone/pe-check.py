#!/usr/bin/env python3
"""Мини-проверка собранного PE: это действительно win64-exe, а не мусор."""
import struct
import sys

path = sys.argv[1]
data = open(path, 'rb').read()
if data[:2] != b'MZ':
    sys.exit(f'{path}: нет DOS-заголовка (MZ)')
pe = struct.unpack('<I', data[60:64])[0]
if data[pe:pe + 4] != b'PE\x00\x00':
    sys.exit(f'{path}: нет PE-сигнатуры')
machine, nsec = struct.unpack('<HH', data[pe + 4:pe + 8])
opt_size = struct.unpack('<H', data[pe + 16:pe + 18])[0]
magic = struct.unpack('<H', data[pe + 24:pe + 26])[0]
subsystem = struct.unpack('<H', data[pe + 24 + 68:pe + 24 + 70])[0]
entry = struct.unpack('<I', data[pe + 24 + 16:pe + 24 + 20])[0]
names = []
base = pe + 24 + opt_size
for i in range(nsec):
    o = base + i * 40
    names.append(data[o:o + 8].rstrip(b'\x00').decode('latin1'))
print(f'    PE ok: machine=0x{machine:x} (0x8664=amd64), format={"PE32+" if magic == 0x20b else "PE32"}, '
      f'subsystem={subsystem} (2=GUI, 3=console), sections={len(names)}, size={len(data):,} B')
if machine != 0x8664:
    sys.exit(f'{path}: ожидался amd64, получен machine 0x{machine:x}')
if subsystem not in (2, 3):
    sys.exit(f'{path}: подозрительная подсистема {subsystem}')
if not entry:
    sys.exit(f'{path}: пустая точка входа')
if '.text' not in names:
    sys.exit(f'{path}: нет секции .text')
