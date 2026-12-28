"""Bounded public document reading, isolated from the HTTP worker."""
import io
import json
import math
import sys


def read(data,model):
    import pypdfium2 as pdfium
    from PIL import Image, ImageOps
    import tesserocr
    Image.MAX_IMAGE_PIXELS=22_000_000
    output=[]
    engine=None

    def recognize(image,number):
        nonlocal engine
        if not model:
            return
        if engine is None:
            engine=tesserocr.PyTessBaseAPI(path=model,lang='eng',oem=tesserocr.OEM.LSTM_ONLY)
        if max(image.size)>1900:
            image.thumbnail((1900,1900))
        engine.SetImage(ImageOps.autocontrast(image.convert('L')))
        text=engine.GetUTF8Text()
        if text.strip() and engine.MeanTextConf()>=45:
            output.append(dict(kind='ocr',page=number,text=text[:16000]))

    if data.startswith(b'%PDF-'):
        doc=pdfium.PdfDocument(data)
        scans=0
        for i in range(min(12,len(doc))):
            page=doc[i]
            text=page.get_textpage().get_text_range()[:16000]
            if sum(c.isalpha() for c in text)>50:
                output.append(dict(kind='pdf',page=i+1,text=text))
            elif model and scans<3:
                size=max(page.get_size())
                if math.isfinite(size) and 1<size<20000:
                    scans+=1
                    recognize(page.render(scale=min(3,1850/size)).to_pil(),i+1)
            page.close()
        doc.close()
    else:
        image=Image.open(io.BytesIO(data),formats=('JPEG','PNG','WEBP'))
        if image.width*image.height<=Image.MAX_IMAGE_PIXELS:
            recognize(ImageOps.exif_transpose(image),1)
    if engine:
        engine.End()
    return output


if __name__=='__main__':
    import resource
    resource.setrlimit(resource.RLIMIT_AS,(850*1024**2,850*1024**2))
    resource.setrlimit(resource.RLIMIT_CPU,(10,11))
    print(json.dumps(read(sys.stdin.buffer.read(14_000_001),sys.argv[1])))
