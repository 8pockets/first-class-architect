"""Original, answer-only study diagrams. Only registered drawings can be embedded."""

from html import escape

from principle_catalog.construction_diagrams import CONSTRUCTION_DIAGRAMS, FILING_DIAGRAMS, SITE_DIAGRAMS
from principle_catalog.foundation_diagrams import FOUNDATION_DIAGRAMS
from principle_catalog.load_diagrams import LOAD_DIAGRAMS
from principle_catalog.planning_diagrams import PLANNING_DIAGRAMS
from principle_catalog.rc_diagrams import RC_DIAGRAMS
from principle_catalog.steel_diagrams import STEEL_DIAGRAMS
from principle_catalog.steel_figures import STEEL_FIGURES
from principle_catalog.timber_diagrams import TIMBER_DIAGRAMS

# All diagrams use a 360-unit wide canvas. Keep measurements in the labels
# and descriptions so they remain legible with magnification or a screen reader.
DIAGRAMS = {
    **FOUNDATION_DIAGRAMS,
    **CONSTRUCTION_DIAGRAMS,
    **SITE_DIAGRAMS,
    **FILING_DIAGRAMS,
    **STEEL_DIAGRAMS,
    **STEEL_FIGURES,
    **RC_DIAGRAMS,
    **TIMBER_DIAGRAMS,
    **LOAD_DIAGRAMS,
    **PLANNING_DIAGRAMS,
    "elastic-slope": (
        "弾性範囲の例。SN400とSN490の直線は重なる。ひずみ0.05％でともに102.5N/mm²。",
        """<path d="M70 28V157H333" fill="none" stroke="#45596e" stroke-width="1.6"/>
        <path d="M70 157L286 31" stroke="#1368bd" stroke-width="6"/>
        <path d="M70 157L286 31" stroke="#ffb14d" stroke-width="2.6" stroke-dasharray="7 5"/>
        <path d="M70 73H214V157" stroke="#50657a" stroke-dasharray="4 3" fill="none"/>
        <circle cx="214" cy="73" r="4" fill="#ad5009"/>
        <text x="12" y="19">応力度（N/mm²）</text><text x="16" y="78">102.5</text>
        <text x="54" y="171">0</text><text x="193" y="176">0.05</text>
        <text x="255" y="196">ひずみ（％）</text>
        <text x="226" y="116">SN400 と SN490</text><text x="242" y="136">傾きは同じ</text>""",
    ),
    "offset": (
        "0.1％オフセット耐力の読み方。ひずみ0.1％から弾性部分に平行な線を引き、曲線との交点の応力度を読む。",
        """<path d="M51 28V153H335" stroke="#45596e" fill="none" stroke-width="1.6"/>
        <path d="M51 153L93 90Q112 61 160 60Q232 58 321 34" stroke="#125ea6" fill="none" stroke-width="3"/>
        <path d="M98 153L180 30" stroke="#c76111" stroke-dasharray="5 4" stroke-width="2"/>
        <path d="M51 60H160M98 147v12" stroke="#aa5206" stroke-dasharray="4 3"/>
        <circle cx="160" cy="60" r="5" fill="#e07314"/>
        <text x="12" y="18">応力度</text><text x="36" y="169">0</text>
        <text x="76" y="176" fill="#a74a00">0.1％</text><text x="276" y="175">ひずみ</text>
        <text x="189" y="84">交点の高さを読む</text>
        <path d="M165 65l18 14M132 104l38 13" stroke="#ae5108" fill="none"/>
        <text x="178" y="122" fill="#a74a00">初めの傾きと平行</text>
        <text x="199" y="198" font-size="12">模式図・縮尺任意</text>""",
    ),
    "truss": (
        "トラスの正面では隣の節点まで2m、上から見ると面の外へ動くのを止める横補剛まで4m。",
        """<text x="14" y="23">正面</text><text x="14" y="43" font-size="12">構面内</text>
        <path d="M95 42H335L275 85H155Z M155 85L215 42L275 85" fill="none" stroke="#50657a" stroke-width="3"/>
        <path d="M95 42H215" stroke="#ec831b" stroke-width="5"/>
        <path d="M95 36V20M215 36V20M95 26H215" stroke="#b7570c" fill="none"/>
        <g fill="#283e52"><circle cx="95" cy="42" r="4"/><circle cx="215" cy="42" r="4"/><circle cx="335" cy="42" r="4"/></g>
        <text x="111" y="17" fill="#a74a00">節点間 2 m</text>
        <path d="M12 101H348" stroke="#cfdae4"/>
        <text x="14" y="126">上から</text><text x="14" y="146" font-size="12">構面外</text>
        <path d="M95 136V180H335V136Z" stroke="#50657a" stroke-width="3" fill="none"/>
        <path d="M95 136H335" stroke="#ec831b" stroke-width="5"/>
        <path d="M95 129V114M335 129V114M95 119H335" stroke="#b7570c" fill="none"/>
        <rect x="167" y="108" width="96" height="21" fill="#f8fbff"/>
        <text x="171" y="123" fill="#a74a00">補剛間 4 m</text>
        <text x="114" y="164">← 横補剛</text><text x="247" y="164">横補剛 →</text>""",
    ),
    "h-beam": (
        "中央が下がる曲げの例。H形鋼の上側フランジに圧縮、下側フランジに引張りが生じる。",
        """<text x="14" y="21">単純梁の中央断面の例</text>
        <path d="M33 37H153V52H99V154H153V169H33V154H87V52H33Z" stroke="#46586a" stroke-width="1.5" fill="#d3deea"/>
        <path d="M34 44H152" stroke="#b93930" stroke-width="12"/>
        <path d="M34 162H152" stroke="#176fc7" stroke-width="12"/>
        <path d="M160 44H188M104 103H188M160 162H188" stroke="#596c80"/>
        <text x="195" y="49" fill="#aa332b">圧縮側フランジ</text>
        <text x="195" y="108">ウェブ</text>
        <text x="195" y="167" fill="#1265b5">引張側フランジ</text>
        <text x="15" y="195" font-size="12">上から荷重を受け、中央が下がる場合</text>""",
    ),
    "nut": (
        "普通ボルトの側面。重ねた鋼板とナットの間に座金。ナットの外にはねじ山が3つ見える例。",
        """<rect x="36" y="32" width="176" height="61" fill="#d6e1ec" stroke="#48627b"/>
        <path d="M36 62H212" stroke="#48627b"/>
        <path d="M88 32V16H160V32H140V163H108V32Z" fill="#9db2c7" stroke="#293d54" stroke-width="1.4"/>
        <rect x="82" y="93" width="84" height="10" fill="#ffbd63" stroke="#974c0d"/>
        <path d="M90 104H158V134H90Z M104 104V134M144 104V134" fill="#ccdae6" stroke="#344c65" stroke-width="1.6"/>
        <path d="M105 143L143 137M105 151L143 145M105 159L143 153" stroke="#283f55" stroke-width="3"/>
        <path d="M160 24H229M212 48H229M158 119H229M145 151H229" stroke="#465c73"/>
        <path d="M166 98L197 82H229" fill="none" stroke="#a74a00"/>
        <text x="235" y="29">ボルト頭</text><text x="235" y="53">鋼板</text>
        <text x="235" y="87" fill="#a74a00">座金</text><text x="235" y="124">ナット</text>
        <text x="235" y="156">2〜3山</text>
        <text x="60" y="193">ナット側に座金を入れた例</text>""",
    ),
    "pitch": (
        "M22のボルトを2本上から見た例。最小ピッチ55mmは隣り合う孔の中心間距離。",
        """<rect x="22" y="54" width="316" height="108" fill="#d7e2ee" stroke="#52677e"/>
        <g fill="#f8fbff" stroke="#344c65"><circle cx="105" cy="108" r="33"/><circle cx="255" cy="108" r="33"/></g>
        <g fill="#a4b9cf" stroke="#344c65"><circle cx="105" cy="108" r="30"/><circle cx="255" cy="108" r="30"/></g>
        <path d="M105 23V151M255 23V151M56 108H303" stroke-dasharray="6 4" stroke="#53687d"/>
        <path d="M105 31H255M105 25V37M255 25V37" stroke="#bc5200" stroke-width="2"/>
        <text x="180" y="20" text-anchor="middle" fill="#a74a00">最小ピッチ 55 mm</text>
        <circle cx="105" cy="108" r="4" fill="#af4900"/><circle cx="255" cy="108" r="4" fill="#af4900"/>
        <text x="180" y="189" text-anchor="middle">軸径 22 mm のボルト</text>""",
    ),
    "fillet": (
        "等脚45度すみ肉溶接の断面。脚のサイズは6mm。直角の頂点から斜辺に垂直な線が有効のど厚4.2mm。",
        """<path d="M47 19H69V147H307V169H47Z" fill="#bdcedf" stroke="#425a71" stroke-width="1.5"/>
        <path d="M69 147V39L177 147Z" fill="#ffdfa9" stroke="#82430d" stroke-width="1.8"/>
        <path d="M69 147L123 93" stroke="#e0720a" stroke-width="4"/>
        <path d="M115 101l8 8 8-8" fill="none" stroke="#974c0d" stroke-width="1.6"/>
        <path d="M69 174V187M177 174V187M69 180H177M40 39H24M40 147H24M31 39V147" stroke="#44596e" fill="none"/>
        <text x="83" y="199">サイズ 6 mm</text><text transform="translate(20 115) rotate(-90)">6 mm</text>
        <path d="M123 93L176 52H197" stroke="#b65307" fill="none"/>
        <text x="204" y="56" fill="#a74a00">有効のど厚</text><text x="204" y="79" fill="#a74a00" font-size="17">4.2 mm</text>
        <text x="204" y="122">斜辺に垂直</text>""",
    ),
    "frame-share": (
        "同じ層間変形でラーメンと筋かいの抵抗を足す例。10mmで40と80、20mmで70と60。合計は120kNと130kN。",
        """<text x="14" y="21">層間変形</text><text x="282" y="21">合計</text>
        <path d="M84 31V140" stroke="#324e68"/>
        <text x="18" y="63">10 mm</text><text x="18" y="118">20 mm</text>
        <path d="M84 41h56v33H84ZM84 96h98v33H84Z" fill="#94b9d8"/>
        <path d="M140 41h112v33H140ZM182 96h84v33H182Z" fill="#ffbf70"/>
        <text x="103" y="63">40</text><text x="187" y="63">80</text><text x="274" y="63">120 kN</text>
        <text x="124" y="118">70</text><text x="215" y="118">60</text><text x="274" y="118">130 kN</text>
        <rect x="53" y="158" width="16" height="16" fill="#94b9d8"/><text x="76" y="172">ラーメン</text>
        <rect x="206" y="158" width="16" height="16" fill="#ffbf70"/><text x="229" y="172">筋かい</text>
        <text x="112" y="197" font-size="12">説明用の数値例</text>""",
    ),
    "embedment": (
        "幅400mmの埋込み柱脚。基礎上端から固定点まで600mm。柱の埋込み深さは800mm以上。",
        """<path d="M18 64H342V187H18Z" fill="#e1e8ef"/>
        <path d="M166 20H220V172H166Z" stroke="#374e66" fill="#aabdd1"/>
        <path d="M18 64H342" stroke="#31485f" stroke-width="2"/>
        <text x="22" y="54">基礎上端</text><text x="232" y="34">幅 400 mm</text>
        <path d="M153 145H237" stroke="#b9520c" stroke-width="2" stroke-dasharray="5 3"/>
        <circle cx="193" cy="145" r="6" fill="#ee7c0a" stroke="#9e4800"/>
        <path d="M131 64H147M139 64V145M131 145H166" fill="none" stroke="#a74a00" stroke-width="1.6"/>
        <text x="40" y="103" fill="#a74a00">固定点</text><text x="39" y="126" fill="#a74a00">600 mm</text>
        <path d="M235 64H251M243 64V172M220 172H251" fill="none" stroke="#354c60" stroke-width="1.6"/>
        <text x="253" y="100">埋込み</text><text x="253" y="122">800 mm</text><text x="253" y="142">以上</text>""",
    ),
}


def render_diagram(name: str) -> str:
    description, drawing = DIAGRAMS[name]
    return (
        f'<svg class="lesson-diagram" role="img" aria-label="{escape(description)}" '
        'viewBox="0 0 360 210" font-size="14" font-weight="550" fill="#223950">'
        f'<rect width="360" height="210" fill="#f8fbff"/>{drawing}</svg>'
    )
