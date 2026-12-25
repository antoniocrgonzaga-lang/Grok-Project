"""
otimizar_modelo.py — prepara um .glb exportado do Blender para o jogo.

O que faz:
  - Renomeia a propriedade extra "pivot" para "pivotNote" (o Three.js
    recente lê "pivot" como ponto de giro e a nave some com posição NaN).
  - Reduz texturas maiores que --max (padrão 2048 px) mantendo a proporção.
  - Converte as texturas de PNG para WebP (bem menores para baixar) e marca o
    arquivo com a extensão EXT_texture_webp, que o GLTFLoader do Three.js lê.
  - Comprime as malhas com meshopt (EXT_meshopt_compression), usando o
    glTF-Transform instalado no projeto (npm install). O jogo descomprime
    ao carregar (ver AssetRegistry.js). Use --sem-compressao para pular.
  - Mantém TODO o resto intacto: materiais, cores por vértice, nós vazios
    (muzzle_*, engine_*...) e as propriedades extras.

O que NÃO faz (o jogo faz sozinho ao carregar, ver AssetRegistry.js):
  - Juntar peças por material (menos chamadas de desenho).
  - Desligar a "transmission" de vidros (cara para renderizar).

O arquivo original nunca é alterado.

Uso (no terminal, na pasta do projeto):
  python tools/otimizar_modelo.py "C:/caminho/Nave_Final.glb" public/models/nave.glb
  python tools/otimizar_modelo.py entrada.glb saida.glb --max 1024 --quality 85

Requer: Python 3, Pillow (pip install pillow) e, para a compressão de
malha, ter rodado "npm install" na pasta do projeto.
"""

import argparse
import io
import json
import os
import shutil
import struct
import subprocess
import sys

from PIL import Image

GLB_MAGIC = b'glTF'
CHUNK_JSON = 0x4E4F534A
CHUNK_BIN = 0x004E4942


def read_glb(path):
    with open(path, 'rb') as f:
        data = f.read()
    magic, version, _length = struct.unpack_from('<4sII', data, 0)
    if magic != GLB_MAGIC or version != 2:
        sys.exit(f'{path} não é um GLB versão 2.')
    offset = 12
    gltf, binary = None, b''
    while offset < len(data):
        chunk_length, chunk_type = struct.unpack_from('<II', data, offset)
        chunk = data[offset + 8: offset + 8 + chunk_length]
        if chunk_type == CHUNK_JSON:
            gltf = json.loads(chunk)
        elif chunk_type == CHUNK_BIN:
            binary = chunk
        offset += 8 + chunk_length
    return gltf, binary


def write_glb(path, gltf, binary):
    # Os blocos de um GLB precisam ter tamanho múltiplo de 4 bytes:
    # o JSON é completado com espaços e o binário com zeros.
    json_bytes = json.dumps(gltf, separators=(',', ':'), ensure_ascii=False).encode('utf-8')
    json_bytes += b' ' * (-len(json_bytes) % 4)
    binary += b'\x00' * (-len(binary) % 4)
    total = 12 + 8 + len(json_bytes) + 8 + len(binary)
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sII', GLB_MAGIC, 2, total))
        f.write(struct.pack('<II', len(json_bytes), CHUNK_JSON))
        f.write(json_bytes)
        f.write(struct.pack('<II', len(binary), CHUNK_BIN))
        f.write(binary)


def convert_image(blob, max_size, quality):
    image = Image.open(io.BytesIO(blob))
    # PNGs de 16 bits por canal: o WebP só aceita 8 bits.
    if image.mode in ('I;16', 'I;16B', 'I'):
        image = image.point(lambda v: v / 256).convert('L')
    if image.mode not in ('RGB', 'RGBA', 'L'):
        image = image.convert('RGBA' if 'A' in image.getbands() else 'RGB')
    original_size = image.size
    if max(image.size) > max_size:
        scale = max_size / max(image.size)
        new_size = (max(1, round(image.width * scale)), max(1, round(image.height * scale)))
        image = image.resize(new_size, Image.LANCZOS)
    out = io.BytesIO()
    # method=6: compressão mais lenta, porém menor. Os valores dos pixels
    # não passam por conversão de cor (importante para normal maps e ORM).
    image.save(out, 'WEBP', quality=quality, method=6)
    return out.getvalue(), original_size, image.size


def main():
    parser = argparse.ArgumentParser(description='Otimiza texturas de um .glb para o jogo.')
    parser.add_argument('entrada')
    parser.add_argument('saida')
    parser.add_argument('--max', type=int, default=2048, help='lado máximo das texturas (px)')
    parser.add_argument('--quality', type=int, default=90, help='qualidade WebP (1-100)')
    parser.add_argument('--sem-compressao', action='store_true', help='não comprime as malhas (meshopt)')
    args = parser.parse_args()

    gltf, binary = read_glb(args.entrada)
    views = gltf.get('bufferViews', [])

    # 0. Propriedades extras com nomes que o Three.js usa para outra coisa.
    #    "pivot" em texto (ex.: "Center of geometry...") vira o ponto de
    #    giro do objeto no Three.js recente e deixa a posição como NaN.
    #    Renomeamos para "pivotNote", como no contrato da CR-09.
    for node in gltf.get('nodes', []):
        extras = node.get('extras')
        if isinstance(extras, dict) and 'pivot' in extras:
            extras['pivotNote'] = extras.pop('pivot')
            print(f'  nó "{node.get("name")}": extra "pivot" renomeado para "pivotNote"')

    # 1. Converte cada imagem embutida e guarda os bytes novos por bufferView.
    replaced = {}
    for index, image in enumerate(gltf.get('images', [])):
        if 'bufferView' not in image:
            print(f'  imagem {index}: externa ({image.get("uri")}), mantida')
            continue
        view = views[image['bufferView']]
        start = view.get('byteOffset', 0)
        blob = binary[start: start + view['byteLength']]
        new_blob, before, after = convert_image(blob, args.max, args.quality)
        replaced[image['bufferView']] = new_blob
        image['mimeType'] = 'image/webp'
        print(f'  {image.get("name", index)}: {before[0]}x{before[1]} {len(blob) / 1e6:.2f} MB'
              f' -> {after[0]}x{after[1]} {len(new_blob) / 1e6:.2f} MB')

    # 2. Remonta o binário, recalculando as posições (com alinhamento de
    #    4 bytes, exigido pelo formato para os dados de malha).
    new_binary = bytearray()
    for index, view in enumerate(views):
        start = view.get('byteOffset', 0)
        chunk = replaced.get(index, binary[start: start + view['byteLength']])
        new_binary += b'\x00' * (-len(new_binary) % 4)
        view['byteOffset'] = len(new_binary)
        view['byteLength'] = len(chunk)
        new_binary += chunk
    if gltf.get('buffers'):
        gltf['buffers'][0]['byteLength'] = len(new_binary)

    # 3. As texturas passam a apontar para as imagens WebP pela extensão
    #    EXT_texture_webp (o glTF "puro" só conhece PNG e JPEG).
    if replaced:
        for texture in gltf.get('textures', []):
            if 'source' in texture:
                source = texture.pop('source')
                texture.setdefault('extensions', {})['EXT_texture_webp'] = {'source': source}
        for key in ('extensionsUsed', 'extensionsRequired'):
            gltf.setdefault(key, [])
            if 'EXT_texture_webp' not in gltf[key]:
                gltf[key].append('EXT_texture_webp')

    # 4. Grava. Com compressão, grava primeiro num arquivo temporário e o
    #    glTF-Transform produz o arquivo final a partir dele.
    temporary = args.saida + '.tmp.glb'
    write_glb(temporary if not args.sem_compressao else args.saida, gltf, bytes(new_binary))
    if not args.sem_compressao:
        compress_meshes(temporary, args.saida)

    before_total = os.path.getsize(args.entrada)
    after_total = os.path.getsize(args.saida)
    print(f'{args.entrada}: {before_total / 1e6:.1f} MB -> {args.saida}: {after_total / 1e6:.2f} MB')


def compress_meshes(source, destination):
    """Comprime as malhas com meshopt via glTF-Transform (npx, na pasta do projeto)."""
    project_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    npx = 'npx.cmd' if os.name == 'nt' else 'npx'
    command = [npx, 'gltf-transform', 'meshopt', os.path.abspath(source), os.path.abspath(destination),
               '--level', 'medium']
    try:
        subprocess.run(command, cwd=project_root, check=True, capture_output=True, text=True)
        os.remove(source)
    except (OSError, subprocess.CalledProcessError) as error:
        # Sem a ferramenta, o modelo continua válido, só maior.
        print(f'  AVISO: compressão de malha falhou ({error}); salvando sem compressão.')
        print('         Rode "npm install" na pasta do projeto e tente de novo.')
        shutil.move(source, destination)


if __name__ == '__main__':
    main()
