'use strict'
// Built-in showcase study course: 《计算机组成原理》 (v3, real XJTU COMP461805 slides & A-paper exam)
// Pairs with two real university PDFs in web/demo/:
//   - /demo/comporg-slides.pdf  (10 real Chinese lecture slides across Ch1/Ch3/Ch5/Ch6/Ch7)
//   - /demo/comporg-exam.pdf    (5 real A-paper final exam pages incl. single-bus CPU design diagram)
;(function(root,factory){
  if(typeof module==='object'&&module.exports) module.exports=factory()
  else root.ForkLearnStudyDemo=factory()
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  const DEMO_VERSION=3
  const lines=(...l)=>l.join('\n')

  function build({F,uid}){
    const d1Id=uid(), d2Id=uid(), d3Id=uid()
    const now=Date.now()

    // Document 1: 10 real XJTU COMP461805 professor slides (lazy-fetched from /demo/comporg-slides.pdf)
    const d1={
      id:d1Id,
      name:'COMP461805-计算机组成原理课件.pdf',
      type:'课件',
      ext:'pdf',
      visual:true,
      organized:true,
      demoDoc:true,
      demoUrl:'/demo/comporg-slides.pdf',
      toc:[
        {title:'第 1 章 计算机系统概论',i:0,level:1},
        {title:'第 2 章 存储器与 Cache 映射',i:2,level:1},
        {title:'第 3 章 数据表示与浮点运算',i:5,level:1},
        {title:'第 4 章 中央处理器与数据通路',i:7,level:1},
        {title:'第 5 章 微程序控制器',i:9,level:1}
      ],
      pages:[
        {title:'第 1 章 计算机系统的层次结构（续）',figure:true,text:lines(
          '第 1 章 计算机系统的层次结构（续）',
          '第 1 级为机器语言计算机（由中央处理器与机器指令系统组成）；第 0 级分为硬联逻辑实现（硬联逻辑控制器 + 数据通路）与微程序控制实现（微程序控制器 + 数据通路）。',
          '本课程主要关注最低两层，讨论这两级机器的结构原理与设计方法。'
        )},
        {title:'第 1 章 存储程序计算机（冯·诺依曼原理）',figure:true,text:lines(
          '第 1 章 存储程序计算机',
          '1945 年冯·诺依曼在研制 EDVAC 时提出存储程序概念：指令和数据均以二进制形式存放在同一存储器中，按地址访问；CPU 依据指令周期的不同阶段区分取回的是指令还是数据。',
          '五大基本功能部件：运算器、控制器、存储器、输入设备、输出设备。'
        )},
        {title:'第 3 章 现代存储系统的层次结构',figure:true,starred:true,text:lines(
          '第 3 章 现代存储系统的层次结构',
          '从顶向下依次为：1 层 CPU 内部通用寄存器组 → 2 层高速缓冲存储器 Cache（平滑主存与 CPU 之间的速度差异）→ 3 层主存（存储系统核心部件）→ 4 层联机辅助存储器（虚拟存储器提高容量）与脱机辅助存储器（备份）。',
          '自上而下存储容量越来越大、成本越来越低；自下而上访问速度越来越快。'
        )},
        {title:'第 3 章 直接相联映射的地址变换',figure:true,starred:true,text:lines(
          '第 3 章 直接相联映射的地址变换',
          '主存地址分为：区号 E、区内块号 B 和块内地址 W；Cache 地址分为：块号 b 和块内地址 w（B 在区内从 0 开始编号，且 b = B）。',
          '区表（按地址访问）保存主存块与 Cache 块的映射关系，表项含区号与有效位。',
          '变换流程：① 按块号 B 访问区表 → ② 若有效位=1，用比较器比较区号 E → ③ 相符则访问 Cache，不相符则访问主存。'
        )},
        {title:'第 3 章 组相联映射的地址变换',figure:true,starred:true,text:lines(
          '第 3 章 组相联映射的地址变换',
          '主存地址分为：区号 E、组号 G、组内块号 B 和块内地址 W；Cache 地址分为：组号 g、组内块号 b 和块内地址 w。',
          '块表（按地址和按内容访问）按组号划分为组表 0 到组表 2^g-1，用来保存主存块与 Cache 块的映射关系。',
          '变换流程：① 根据组号 G 按地址定位到对应组表 → ② 根据区号 E + 组内块号 B 在组内进行相联比较 → ③ 相符则访问 Cache，不相符则访问主存。'
        )},
        {title:'第 5 章 32 位 IEEE 754 标准浮点数',figure:true,starred:true,text:lines(
          '第 5 章 32 位 IEEE 754 标准浮点数',
          '格式切分为：符号位 S（第 31 位，占 1 位，0 正 1 负）、阶码 E（第 30~23 位，占 8 位，移码表示，偏置常数 +127）、尾数 M（第 22~0 位，占 23 位，原码表示，隐藏最高有效位 1）。',
          '规格化真值公式：X = (-1)^S × (1.M) × 2^(E-127)（E 取值 1~254）。',
          '特殊值：E=0 且 M=0 为 ±0；E=255 且 M=0 为 ±∞；E=0 且 M≠0 为非规格化数（隐藏位 0）；E=255 且 M≠0 为 NaN（非数）。'
        )},
        {title:'第 5 章 IEEE 754 标准应用举例',figure:true,text:lines(
          '第 5 章 IEEE 754 标准应用举例',
          '例 1：将 (100.25)10 转换成 32 位短浮点数格式。',
          '(1) 转二进制：(100.25)10 = (110 0100.01)2；(2) 规格化：1.1001 0001 × 2^6（指数 110_2）；',
          '(3) 算阶码移码：127 + 6 = 133 = (1000 0101)2；(4) 拼接 S=0、E=10000101、M=100100010000...，十六进制值为 42C8 8000H。'
        )},
        {title:'第 6 章 寄存器传输语言 RTL 与模型机数据通路',figure:true,starred:true,text:lines(
          '第 6 章 寄存器传输语言 RTL · 模型机数据通路',
          '模型机数据通路包含运算器寄存器（ALU、GPRS 32×32 位、Temp）、控制寄存器（IR、PC）、存储器寄存器（MAR、MDR）与 32 位存储器总线，以及接收状态标志/Ready 并发出控制命令（如 MemR）的控制单元。',
          '取指令操作序列通过 PC→MAR 读主存，MDR→IR 装入指令，同时 ALU 完成 PC+4 更新。'
        )},
        {title:'第 6 章 CPU 结构分类 —— 流水 CPU',figure:false,text:lines(
          '第 6 章 CPU 结构分类（续）—— 流水 CPU',
          '数据通路类似于单周期，时序控制类似于多周期；利用部件冗余技术，指令周期由多个时钟周期组成，每个时钟周期结束缓存结果。',
          '多条指令在数据通路上重叠执行：相对于多周期 CPU，单条指令周期长度不变，但程序整体运行时间显著缩短。'
        )},
        {title:'第 7 章 微程序控制单元的基本结构',figure:true,text:lines(
          '第 7 章 微程序控制单元的基本结构',
          '基本组成：控制存储器 CM（存放全部微程序）、控存地址寄存器 CMAR（时钟 P0 触发）、微指令寄存器 μIR（含 μOP 微操作控制字段与 μAddr 下址字段，时钟 P1 触发）、微地址选择逻辑（接收 IR 操作码 OP、状态标志与 μAddr 决定下一条微指令地址）。'
        )}
      ]
    }

    // Document 2: Companion GitHub-style Markdown notes
    const d2={
      id:d2Id,
      name:'计组核心公式与易错精讲.md',
      type:'讲义',
      ext:'md',
      visual:false,
      organized:true,
      demoDoc:true,
      pages:[
        {title:'Cache 三种映射与地址字段拆解口诀',text:lines(
          '## Cache 三种映射一眼分清',
          '',
          '做 Cache 地址切分题，记住**从低位往高位依次切**：',
          '',
          '1. **块内地址 $W$**（最低位）：由**块大小**决定（如每块 64 B 则 $W = \\log_2 64 = 6$ 位）。',
          '2. **直接映射**切出 **区内块号 $B$**：由 Cache 总块数决定，区表只需**按地址直接查** 1 次再比较区号 $E$，硬件最省但冲突率高。',
          '3. **组相联映射**切出 **组号 $G$**：由 Cache 总组数决定，先按 $G$ **按地址定位到对应组表**，再在组内用 $(E, B)$ **按内容并行相联比较**——这就是教材强调块表「按地址和按内容访问」的原因！',
          '',
          '> **必避陷阱**：主存地址里直接映射的 `B` 在每个区内都从 `0` 开始编号，因此 `b = B` 直接对应 Cache 块号。'
        )},
        {title:'IEEE 754 与双符号位补码浮点易错点',text:lines(
          '## IEEE 754 与双符号位补码对比',
          '',
          '| 对比项 | 32 位 IEEE 754 标准 | 考题常见「双符号位补码浮点」 |',
          '| :--- | :--- | :--- |',
          '| **阶码表示** | 8 位移码，偏置 $+127$（范围 $1\\sim 254$） | 补码（阶符 2 位 `00` 正 / `11` 负，便于判阶溢出） |',
          '| **尾数表示** | 23 位原码 + 隐藏位 `1.` | 补码（数符 2 位 `00` 正 / `11` 负，双符号位判尾数溢出） |',
          '| **对阶原则** | 小阶向大阶看齐，尾数右移 | 小阶向大阶看齐，**补码算术右移**（高位补符号位） |',
          '| **舍入规则** | 就近舍入 / 0 舍 1 入等 | 题干若写明「0 舍 1 入」，移出最高位为 `1` 则末位 `+1` |'
        )},
        {title:'单总线 CPU 的 RTL 微操作写法模板',text:lines(
          '## 单总线 CPU 设计题万能四步模板',
          '',
          '单总线结构里，**同一时钟周期总线上只能传输一个数据**，因此 ALU 必须借助暂存器 `A`、`B`（或 `Y`、`Z`）分拍送入两个操作数：',
          '',
          '1. **取指（公用 3 拍）**：`MAR ← (PC), PC ← (PC)+1` → `MDR ← M(MAR)` → `IR ← (MDR)`。',
          '2. **取第一操作数**：`A ← (R1)`（`R1Oe, AWr`）。',
          '3. **取第二操作数**：`B ← (R2)`（`R2Oe, BWr`）。',
          '4. **ALU 运算并写回**：`R1 ← (A) - (B)`（`ALUOp(-), SLT(V), R1Wr`）。',
          '',
          '> **检查连线套路**：单总线 CPU 凡需上总线送数或从总线收数的部件都要画双向/单向总线连接；`A`、`B` 出口直连 `ALU` 两输入端不经过主总线！'
        )}
      ]
    }

    // Document 3: Real 5-page XJTU CompOrg A-Paper Final Exam (lazy-fetched from /demo/comporg-exam.pdf)
    const d3={
      id:d3Id,
      name:'计算机组成原理-期末试题A卷.pdf',
      type:'往年题',
      ext:'pdf',
      visual:true,
      organized:true,
      demoDoc:true,
      demoUrl:'/demo/comporg-exam.pdf',
      pages:[
        {
          title:'西安交通大学考试题 A 卷 · 第 1 页（选择 1–4）',
          figure:false,
          text:lines(
            '西安交通大学考试题 A 卷 课程：计算机组成原理 A',
            '一、多选一填空：（10 分）',
            '1、在存储程序计算机中，指令和数据均以二进制形式存放在存储器中，CPU 区别它们的依据是（ ）。A. 指令操作码的译码结果 B. 指令和数据所在的存储器单元 C. 指令和数据的寻址方式 D. 指令周期的不同阶段',
            '2、在计算机中，定点整数补码乘法和移码加法的计算方法是（ ）。'
          )
        },
        {
          title:'西安交通大学考试题 A 卷 · 第 2 页（选择 5–8）',
          figure:false,
          text:lines(
            '5、存储器的速度、容量和位价格是衡量其性能的主要指标。下列哪种方法并不能提高存储器的存取速度（ ）。A. 虚拟存储器 B. 多体存储器 C. 高速存储元件 D. Cache',
            '6、设某计算机的 CPU 主频为 20MHz，每条指令的指令周期平均有 4 个时钟周期，则该机的平均指令执行速度是（ ）。A. 1MIPS B. 2MIPS C. 4MIPS D. 5MIPS'
          )
        },
        {
          title:'西安交通大学考试题 A 卷 · 第 3 页（简答与指令格式）',
          figure:false,
          text:lines(
            '二、简答题：（每小题 5 分，共 15 分）',
            '3、微指令操作控制字段有哪些常用的微命令编码方式？各有何特点？假设某机有 80 条指令，平均每条指令由 6 条微指令编制的微程序实现，其中有一条取指微指令是所有指令公用的。已知微指令长度为 32 位，则控制存储器容量至少需要多大？',
            '三、指令格式设计：（15 分）某计算机的指令字长 16 位，指令分为零地址、一地址、二地址 3 种格式……'
          )
        },
        {
          title:'西安交通大学考试题 A 卷 · 第 4 页（I/O 与浮点运算）',
          figure:false,
          text:lines(
            '五、I/O 系统：（13 分）一磁盘组共 11 片盘，记录面为 20 面……',
            '六、数据表示与运算：（16 分）在某 16 位计算机中，浮点数占 2 个字节，且阶码和尾数均用补码表示。其中，阶符 2 位、阶码 4 位、数符 2 位、尾数 8 位，计算过程中采用 0 舍 1 入法进行舍入。执行 C 程序段 x=-21/32, y=1/2, x*=pow(2,-16), y*=pow(2,-14), z=x+y，写出第 8 行语句的具体计算过程及结果。'
          )
        },
        {
          title:'西安交通大学考试题 A 卷 · 第 5 页（七、CPU 设计）',
          figure:true,
          figBoxes:[{x0:0.145,y0:0.395,x1:0.915,y1:0.665}],
          text:lines(
            '西安交通大学考试题 七、CPU 设计：（16 分）',
            '某计算机主要操作部件如下图示所示：R0~R3 通用寄存器，IR 指令寄存器，PC 程序计数器（具有自增功能），A、B 暂存器，MM 主存储器，MDR 存储器数据寄存器，MAR 存储器地址寄存器，ALU 多功能算术/逻辑运算单元。',
            '(1) 请指出该 CPU 采用了哪种总线结构？补充各部件间的主要连接线，并注明数据流动方向；',
            '(2) 对于指令 SUB R1, R2（功能 R1←(R1)-(R2)），用 RTL 描述该指令周期中每个时钟周期执行的微操作序列，以及对应微操作命令序列；',
            '(3) 请问指令 SUB R1, R2 的 CPI 是多少？'
          )
        }
      ]
    }

    // 5 Chapters -> 6 Sections (realistic university outline with chapter grouping)
    const sec1={id:uid(),group:'第 1 章 计算机系统概论',title:'1.1 系统层次结构与冯·诺依曼原理',doc:d1Id,start:0,end:1,state:2,priority:'normal',
      goal:'理清硬联逻辑/微程序第 0 级与机器语言第 1 级关系，掌握冯·诺依曼存储程序原理及 MIPS 计算',
      concepts:'计算机层次结构、硬联逻辑与微程序、冯·诺依曼存储程序、指令周期区分指令与数据',
      focus:'CPU 依据指令周期的不同阶段区分指令与数据，而非凭存储地址或编码形式'}
    const sec2={id:uid(),group:'第 2 章 存储器与 Cache 映射',title:'2.1 存储层次与 Cache 地址映射变换',doc:d1Id,start:2,end:4,state:2,priority:'core',
      links:[{doc:d2Id,start:0,end:0},{doc:d3Id,start:1,end:1}],
      goal:'看懂现代存储层次，精通直接相联与组相联 Cache 的地址位域切分、区表/块表查询流程及对比',
      concepts:'存储层次、Cache 局部性、直接相联映射 (E|B|W)、组相联映射 (E|G|B|W)、区表与块表',
      focus:'直接映射按地址查区表、组相联先按组号定位组表再按内容相联比较；虚拟存储器扩大容量而非提速'}
    const sec3={id:uid(),group:'第 3 章 数据表示与浮点运算',title:'3.1 32 位 IEEE 754 标准与浮点加减运算',doc:d1Id,start:5,end:6,state:2,priority:'core',
      links:[{doc:d2Id,start:1,end:1},{doc:d3Id,start:3,end:3}],
      goal:'精通 32 位 IEEE 754 编码互转与特殊值边界，熟练完成双符号位补码浮点对阶、0 舍 1 入与规格化',
      concepts:'IEEE 754 (1+8+23)、偏置常数 +127、隐藏位 1.M、双符号位补码、对阶与 0 舍 1 入',
      focus:'IEEE 754 阶码移码 +127 与隐藏位 1；补码浮点对阶算术右移补符号位、双符号位 01/10 判溢出'}
    const sec4={id:uid(),group:'第 4 章 中央处理器与数据通路',title:'4.1 模型机数据通路、RTL 与流水线 CPU',doc:d1Id,start:7,end:8,state:2,priority:'core',
      links:[{doc:d2Id,start:2,end:2},{doc:d3Id,start:4,end:4}],
      goal:'看懂模型机及单总线 CPU 数据通路与控制信号，熟练书写指令周期的 RTL 微操作序列并计算 CPI',
      concepts:'数据通路、RTL 寄存器传输语言、单总线结构、取指/执行微操作、CPI 与流水线重叠执行',
      focus:'单总线同拍只能传一个数，ALU 借助暂存器 A/B 分拍送操作数；流水线缩短程序总时间但不缩短单条指令周期'}
    const sec5={id:uid(),group:'第 5 章 控制器设计',title:'5.1 微程序控制单元基本结构与控存容量',doc:d1Id,start:9,end:9,state:0,priority:'core',
      links:[{doc:d3Id,start:2,end:2}],
      goal:'掌握控制存储器 CM、CMAR、μIR 与微地址选择逻辑协同工作机制，会算控存最小容量',
      concepts:'控制存储器 CM、CMAR、μIR (μOP|μAddr)、微地址选择逻辑、公用取指微指令',
      focus:'微程序控存容量计算须扣掉重复计数的公用取指微指令并向上取 2 的整数次幂'}

    const sections=[sec1,sec2,sec3,sec4,sec5]

    const rootOverview=lines(
      '### 课程学习总览',
      '本示范课程直接采用真实高校《计算机组成原理》（`COMP461805`）核心课件与期末 A 卷真题，带你体验 ForkLearn 完整复习流：',
      '- **当前已打开高光章节**：`2.1 存储层次与 Cache 地址映射`——左侧呈现真实教授课件（直接相联与组相联映射图），右侧同步精讲并内置 32 位位域图、对比表与嵌套分支追问。',
      '- **真题库已就绪（6 道真实期末 A 卷真题）**：含官方答案标注、16 位浮点 C 代码推导、以及**第 5 页单总线 CPU 设计大题原卷框图精准裁切**。',
      '- **考前速记与未讲章节**：右上角「笔记本」内嵌完整 `✦ 考前速记`；`第 5 章 微程序控制单元` 保留为未讲状态，绑定模型后可直接体验一键生成讲解。'
    )

    const cramUser=F.message('user','考前速记')
    cramUser.task='review'
    const cramReply=F.message('assistant',lines(
      '### 一、计组考场必背核心公式',
      '',
      '| 考点 | 必背公式 / 规则 | 致命易错点 |',
      '| :--- | :--- | :--- |',
      '| **CPU 性能** | $\\mathrm{MIPS} = \\dfrac{f_{\\text{主频}}}{\\mathrm{CPI} \\times 10^6}$ | 单位换算：$20\\,\\mathrm{MHz},\\ \\mathrm{CPI}=4 \\Rightarrow 5\\,\\mathrm{MIPS}$ |',
      '| **IEEE 754 单精度** | $X = (-1)^S \\times (1.M) \\times 2^{E-127}$ | 偏置常数是 **$+127$**（非 $+128$）；规格化阶码 $E \\in [1,254]$，隐含前导 `1.` |',
      '| **Cache 组相联** | $\\text{主存地址} = E \\mid G \\mid B \\mid W$ | 组号 $G$ 按**地址**定位组表，$(E,B)$ 在组内按**内容**并行比较 |',
      '| **微程序控存容量** | $N_{\\text{微指令}} = N_{\\text{指令}} \\times (k - 1) + 1$ | 别忘减去重复计算的**公用取指微指令**，地址深度再向上取 $2^n$ |',
      '',
      '### 二、四大高频概念陷阱对照',
      '- **如何区分指令与数据**：CPU 依据**指令周期的不同阶段**（取指周期读出为指令，执行周期读出为数据），与存储地址无关。',
      '- **虚拟存储器 ≠ 提速**：Cache、多体交叉、高速元件提升存取**速度**；虚拟存储器解决的是**容量**问题。',
      '- **双符号位补码溢出**：`00` 正、`11` 负无溢出；`01` 正溢、`10` 负溢；尾数溢出时需**右规**（阶码 $+1$）。',
      '- **单总线 CPU 写 RTL**：同一拍总线上只能走一个数，双目运算必须分两拍把操作数送入暂存器 `A`、`B`。',
      '',
      '### 三、全课五章一句话串联',
      '1. **Ch1 概论**：存储程序定根基，第 0 级硬布线/微程序撑起机器指令。',
      '2. **Ch2 存储器**：Cache 借局部性缩速差，直接映射最简、组相联折中最优。',
      '3. **Ch3 数据运算**：IEEE 754 移码 +127 藏前导 1，补码浮点对阶看大阶、算术右移补符号。',
      '4. **Ch4 CPU 通路**：单总线靠 A/B 暂存解冲突，流水线靠重叠执行压总耗时。',
      '5. **Ch5 控制器**：CM 存微程序，μIR 发微命令并由微地址逻辑定下址。'
    ),'ForkLearn')
    cramReply.task='review'

    const r=F.root('计算机组成原理','学习主题',[cramUser,cramReply])
    r.demo=true
    r.demoVersion=DEMO_VERSION
    r.preferred='codex'
    r.brief='采用真实高校 COMP461805 课件与期末 A 卷，覆盖存储层次与 Cache 映射、IEEE 754 浮点、模型机数据通路 RTL 与单总线 CPU 设计。'

    const all=[r]
    function makeChapter(sec,lectureText,refs,extra={}){
      const ch=Object.assign(F.root(sec.title,'学习主题',[]),{parent:r.id,chapter:sec.id,...extra})
      const uMsg=F.message('user','精讲本节：'+sec.title)
      uMsg.task='teach'
      const aMsg=F.message('assistant',lectureText,'ForkLearn')
      aMsg.task='teach'
      aMsg.refs=refs
      ch.messages.push(uMsg,aMsg)
      all.push(ch)
      return {ch,aMsg}
    }

    // Chapter 1.1
    const {ch:ch1}=makeChapter(sec1,lines(
      '### 1. 计算机系统的最低两层',
      '对照左侧[计算机系统的层次结构](#ref-1)，高级语言最终编译为第 1 级的**机器语言指令**；而真正把机器指令变成电信号动作的第 0 级，主要有两条经典实现路线：',
      '',
      '```mermaid',
      'flowchart LR',
      '  A[第 1 级: 机器语言指令] --> B[第 0 级: 硬联逻辑控制器]',
      '  A --> C[第 0 级: 微程序控制器]',
      '  B --> D[数据通路 ALU / 寄存器 / 总线]',
      '  C --> D',
      '```',
      '',
      '### 2. 冯·诺依曼存储程序原理（期末必考）',
      '回到左侧[存储程序计算机](#ref-2)：指令和数据**同等以二进制存于同一主存**。考场最常考的问题是「CPU 如何区分读出来的是指令还是数据？」——答案唯一：**依靠指令周期的不同阶段**（取指阶段取回的是指令，执行阶段读写的是数据）。'
    ),[{doc:d1Id,i:0},{doc:d1Id,i:1}],{done:true,takeaway:'CPU 靠指令周期的不同阶段区分指令与数据；第 0 级分为硬布线与微程序两种控制实现。'})

    // Chapter 2.1 — STAR LANDING CHAPTER! (Real XJTU Storage Hierarchy + Direct + Set-Associative Cache Slides!)
    const {ch:ch2,aMsg:ch2Msg}=makeChapter(sec2,lines(
      '### 1. 现代存储层次：速度与容量的平衡',
      '看左侧[现代存储系统的层次结构](#ref-1)：CPU 与主存之间速度差达百倍，因此引入 **Cache** 平滑速度差异；而位于主存下方的**虚拟存储器（联机辅存）**核心目的是扩大逻辑容量，**不能提高单次存取速度**。',
      '',
      '### 2. 直接相联映射：硬件最简的地址变换',
      '对照左侧[直接相联映射的地址变换](#ref-2)，主存地址按「区号 $E$ + 区内块号 $B$ + 块内地址 $W$」切分，其中 $B$ 在每个区内均从 `0` 开始编号，因此直接对应 Cache 块号 $b$：',
      '',
      '{{bitfield: 主存区号 E (存入区表比较); 区内块号 B (直接定位 Cache 块 b); 块内偏移 W (字/字节定位)}}',
      '',
      '- **三步查表**：① 用 $B$ **按地址访问区表** → ② 若有效位为 `1`，比较区表中存的区号与当前 $E$ → ③ 相符直接命中 Cache，否则访主存并调块。',
      '- **致命短板**：不同区的同号块只能挤进同一个 Cache 块，极易发生**冲突未命中（抖动）**。',
      '',
      '### 3. 组相联映射：工程界最主流的折中方案',
      '滑动到左侧[组相联映射的地址变换](#ref-3)，把 Cache 分成 $2^g$ 组，每组含多块（如 4 路组相联），主存地址切分为四段：',
      '',
      '{{bitfield: 主存区号 E; 组号 G (按地址选组表); 组内块号 B; 块内偏移 W}}',
      '',
      '- **块表的双模式查询**：先根据组号 $G$ **按地址定位到对应组表**，再在组内用 $(E, B)$ **按内容并行相联比较**。结合[Cache 映射地址拆解口诀](#ref-4)，这就是全相联与直接映射的完美融合：',
      '',
      '{{visual: <table style="width:100%;border-collapse:collapse;font-size:13px"><thead><tr style="background:rgba(20,116,91,.10)"><th style="padding:8px 10px;text-align:left;border:1px solid rgba(128,128,128,.22)">映射方式</th><th style="padding:8px 10px;text-align:left;border:1px solid rgba(128,128,128,.22)">主存地址字段</th><th style="padding:8px 10px;text-align:left;border:1px solid rgba(128,128,128,.22)">查找方式</th><th style="padding:8px 10px;text-align:left;border:1px solid rgba(128,128,128,.22)">特点</th></tr></thead><tbody><tr><td style="padding:8px 10px;border:1px solid rgba(128,128,128,.22)"><b>直接相联</b></td><td style="padding:8px 10px;border:1px solid rgba(128,128,128,.22)"><code>E | B | W</code></td><td style="padding:8px 10px;border:1px solid rgba(128,128,128,.22)">按地址查区表 + 单比较器</td><td style="padding:8px 10px;border:1px solid rgba(128,128,128,.22)">成本最低、冲突率高</td></tr><tr><td style="padding:8px 10px;border:1px solid rgba(128,128,128,.22)"><b>组相联（主流）</b></td><td style="padding:8px 10px;border:1px solid rgba(128,128,128,.22)"><code>E | G | B | W</code></td><td style="padding:8px 10px;border:1px solid rgba(128,128,128,.22)">组间按地址 + 组内按内容</td><td style="padding:8px 10px;border:1px solid rgba(128,128,128,.22)">速度与命中率最佳平衡</td></tr><tr><td style="padding:8px 10px;border:1px solid rgba(128,128,128,.22)"><b>全相联</b></td><td style="padding:8px 10px;border:1px solid rgba(128,128,128,.22)"><code>块号 | W</code></td><td style="padding:8px 10px;border:1px solid rgba(128,128,128,.22)">全表按内容并行比较</td><td style="padding:8px 10px;border:1px solid rgba(128,128,128,.22)">冲突最少、比较器昂贵</td></tr></tbody></table>}}'
    ),[{doc:d1Id,i:2},{doc:d1Id,i:3},{doc:d1Id,i:4},{doc:d2Id,i:0}],{done:true,takeaway:'直接映射按地址查区表；组相联「组间按地址定位、组内按内容相联比较」，兼顾硬件开销与命中率。'})

    // Chapter 3.1 (Real XJTU IEEE 754 Slides!)
    const {ch:ch3,aMsg:ch3Msg}=makeChapter(sec3,lines(
      '### 1. 32 位 IEEE 754 浮点数位域结构',
      '对照左侧[32 位 IEEE 754 标准浮点数](#ref-1)，单精度浮点数共 32 位，由数符 $S$、阶码 $E$ 与尾数 $M$ 拼接而成：',
      '',
      '{{bitfield: 数符 S (1位 · bit 31); 阶码 E · 移码偏置+127 (8位 · bit 30..23); 尾数 M · 原码隐含1 (23位 · bit 22..0)}}',
      '',
      '当阶码 $E \\in [1, 254]$ 时为**规格化数**，隐藏小数点左侧固定为 `1`，实际真值：',
      '$$X = (-1)^S \\times (1.M)_2 \\times 2^{E - 127}$$',
      '',
      '### 2. 手算实战：$(100.25)_{10}$ 转 IEEE 754 十六进制',
      '跟着左侧[IEEE 754 标准应用举例](#ref-2)走完四步：',
      '1. **转二进制**：$(100.25)_{10} = (110\\,0100.01)_2$。',
      '2. **规格化**：右移 6 位得 $1.1001\\,0001_2 \\times 2^{6}$。',
      '3. **算阶码移码**：$E = 127 + 6 = 133 = (1000\\,0101)_2$。',
      '4. **按 4 位分组写十六进制**：`0 10000101 10010001000...` = **`42C8 8000H`**。',
      '',
      '注意对比[IEEE 754 与双符号位补码浮点](#ref-3)：期末大题常改用「双符号位补码阶码 + 双符号位补码尾数」，对阶右移时必须按补码**算术右移**！'
    ),[{doc:d1Id,i:5},{doc:d1Id,i:6},{doc:d2Id,i:1}],{done:true,takeaway:'IEEE 754 单精度偏置常数 +127、隐藏前导 1；双符号位补码浮点对阶需算术右移补符号位。'})

    // Chapter 4.1 (Real XJTU RTL Datapath & Pipeline Slides!)
    const {ch:ch4,aMsg:ch4Msg}=makeChapter(sec4,lines(
      '### 1. 模型机数据通路与取指 RTL',
      '对照左侧[模型机数据通路](#ref-1)，整颗 CPU 按功能拆成三块：**运算器区**（`ALU / GPRS / Temp`）、**控制寄存器区**（`IR / PC`）与**存储器接口区**（`MAR / MDR / 32 位总线`），所有数据流动由控制单元发出的微命令（如 `MemR`）节拍触发。',
      '',
      '以单总线 `SUB R1, R2` 为例（参考[单总线 RTL 写法模板](#ref-3)），必须分 6 个时钟周期完成：',
      '```text',
      'T1: MAR ← (PC), PC ← (PC) + 1          // PCOe, MARWr, +1',
      'T2: MDR ← M(MAR)                       // MemRd, MDRWr',
      'T3: IR  ← (MDR)                        // MDROe, IRWr',
      'T4: A   ← (R1)                         // R1Oe, AWr',
      'T5: B   ← (R2)                         // R2Oe, BWr',
      'T6: R1  ← (A) - (B)                    // ALUOp(-), SLT(V), R1Wr',
      '```',
      '',
      '### 2. 流水线 CPU：为什么能缩短程序总时间？',
      '看左侧[流水 CPU 结构分类](#ref-2)：多条指令在数据通路的不同功能段**重叠执行**，单条指令周期长度虽不变，但吞吐率逼近每拍 1 条：',
      '',
      '{{gantt: 指令 I1: IF[0,1], ID[1,2], EX[2,3], MEM[3,4], WB[4,5] | 指令 I2: IF[1,2], ID[2,3], EX[3,4], MEM[4,5], WB[5,6] | 指令 I3: IF[2,3], ID[3,4], EX[4,5], MEM[5,6], WB[6,7]}}'
    ),[{doc:d1Id,i:7},{doc:d1Id,i:8},{doc:d2Id,i:2}],{done:true,takeaway:'单总线同拍只能走一个数，ALU 依赖暂存器 A/B 分拍送数；流水线通过指令重叠提升吞吐率。'})

    // Chapter 5.1 (Untaught elective chapter so user can try generating a fresh lecture!)
    const ch5=Object.assign(F.root(sec5.title,'学习主题',[]),{parent:r.id,chapter:sec5.id})
    all.push(ch5)

    // Helper: create authentic branching follow-up nodes with exact visible-text offsets
    function addFork(parentNode,parentMsg,quotePhrase,question,answer,extra={}){
      const shown=F.visible(parentMsg)
      const at=shown.indexOf(quotePhrase)
      const a=at>=0?F.anchor(parentMsg,at,at+quotePhrase.length):null
      const child=F.child(parentNode,a,question)
      child.title=extra.title||question.slice(0,26)
      if(extra.done) child.done=true
      if(extra.takeaway) child.takeaway=extra.takeaway
      if(extra.pageAsk) child.pageAsk=extra.pageAsk
      const reply=F.message('assistant',answer,'ForkLearn')
      if(extra.refs) reply.refs=extra.refs
      child.messages.push(reply)
      all.push(child)
      return {child,reply}
    }

    // 2-level nested follow-up chain under §2.1 (showcases deep tree + nested branching!)
    const {child:b1,reply:b1Reply}=addFork(
      ch2,ch2Msg,'块表的双模式查询',
      '为什么组相联的块表既要「按地址」又要「按内容」访问？',
      lines(
        '因为组相联把查找拆成了两步，各取所长：',
        '- **第一步（按地址访问）**：直接拿组号 $G$ 当行索引，一次译码就定位到对应的组表（比如 64 组里只看第 $G$ 组），避免像全相联那样把整个 Cache 所有表项都拿去比较；',
        '- **第二步（按内容相联比较）**：同一组内通常只有 2～8 块，硬件只需配 2～8 个比较器，把 $(E, B)$ 与组内表项并行比对，1 个周期就能判定命中哪一块。',
        '',
        '这样既避开了直接映射的剧烈冲突，又把昂贵的相联比较器数量压低了几十倍。'
      ),
      {title:'块表为何既按地址又按内容访问？',done:true,takeaway:'组间按地址译码缩小范围，组内少量比较器按内容并行比对，兼顾成本与命中率。',refs:[{doc:d1Id,i:4}]}
    )
    addFork(
      b1,b1Reply,'相联比较器数量',
      '那写直达（Write-Through）和写回法（Write-Back）在写未命中时怎么配对？',
      lines(
        '工程与考题里有两种标准搭配：',
        '- **写直达 + 非写分配（No-Write-Allocate）**：写命中时同时写 Cache 与主存；写未命中时直接写主存、**不调块进 Cache**（适合简单一致系统）。',
        '- **写回法 + 写分配（Write-Allocate）**：写命中只改 Cache 并把**修改位（脏位）置 1**；写未命中先把主存块调进 Cache 再修改，直到该块被替换时才统一写回主存。'
      ),
      {title:'写直达与写回法如何配对写分配？',done:true,takeaway:'写直达常配非写分配；写回法常配写分配+脏位延迟写回。',refs:[{doc:d1Id,i:4}]}
    )

    // Second branch under §2.1
    addFork(
      ch2,ch2Msg,'冲突未命中（抖动）',
      '什么访问序列最容易触发直接映射的 Cache 抖动？',
      lines(
        '当程序反复交替访问两个**主存区号 $E$ 不同、但区内块号 $B$ 相同**的数组元素时（例如步长恰好等于 Cache 总容量的双数组遍历），两个块映射到同一个 Cache 行，每次访问都把对方踢出，命中率直接跌到 `0%`。',
        '',
        '改用 2 路或 4 路组相联后，同一组可同时容纳这两块，抖动立即消失。'
      ),
      {title:'直接映射何时触发 0% 命中率抖动？',refs:[{doc:d1Id,i:3}]}
    )

    // Box-select pageAsk branch under §2.1 (referencing real XJTU A-Paper Page 5 CPU design figure!)
    const boxChild=Object.assign(F.root('框选提问 · 单总线 CPU 补连线与 CPI','学习主题',[]),{
      parent:ch2.id,
      pageAsk:{doc:d3Id,i:4,pages:[4],cropCount:1},
      done:true,
      takeaway:'单总线 CPU 靠 A/B 暂存器向 ALU 分拍送数；SUB R1, R2 共需 6 拍（CPI = 6）。'
    })
    const boxU=F.message('user','[框选原图 · 期末试题 A 卷第 5 页]\n请帮我检查图中缺失的数据连线，并写出 SUB R1, R2 的 RTL 与 CPI。')
    const boxA=F.message('assistant',lines(
      '看原卷框图，这是一个典型的**单总线 CPU 结构**：',
      '1. **需补全的主要数据连线**：`总线 → IR`、`总线 ↔ PC`、`总线 → A`、`总线 → B`、`A/B 输出端 → ALU 两输入端`、`总线 → MAR`。',
      '2. **为何不能让 R1、R2 同时上总线进 ALU？** 单总线每拍只能传 1 个数，必须先 `T4: A←(R1)`、再 `T5: B←(R2)`，最后 `T6: R1←(A)-(B)`。',
      '3. **CPI**：取指 3 拍 + 执行 3 拍 = **6**。'
    ),'ForkLearn')
    boxA.refs=[{doc:d3Id,i:4},{doc:d1Id,i:7}]
    boxChild.messages.push(boxU,boxA)
    all.push(boxChild)

    // Follow-up under §3.1
    addFork(
      ch3,ch3Msg,'算术右移',
      '补码浮点对阶右移时，如果尾数是负数（双符号位 11）高位补 0 还是补 1？',
      lines(
        '必须**补 `1`（补符号位）**！',
        '- 补码算术右移的规则是「符号位不变，空出的最高数值位补符号位」：正数（`00.xxx`）右移补 `0`，负数（`11.xxx`）右移补 `1`。',
        '- 如果误补成 `0`，负数会瞬间变成正数，整道大题直接算错。'
      ),
      {title:'负数补码对阶右移高位补什么？',done:true,refs:[{doc:d2Id,i:1}]}
    )

    // Follow-up under §4.1
    addFork(
      ch4,ch4Msg,'单条指令周期长度虽不变',
      '为什么说流水线没有缩短单条指令的执行时间，有时甚至略微变长？',
      lines(
        '因为流水线把指令分成 $k$ 段后，**时钟周期必须迁就最慢的那一段**，再加上段间锁存器的建立/延迟开销，单条指令从头到尾的延迟（Latency）往往等于甚至略大于非流水线。',
        '',
        '流水线真正赚到的是**吞吐率（Throughput）**：装满流水线后每个时钟周期都能完成 1 条指令，跑几百万条指令的总耗时大幅缩短。'
      ),
      {title:'流水线为何不缩短单条指令延迟？',refs:[{doc:d1Id,i:8}]}
    )

    // 6 Curated Past Exam Bank Questions — straight from REAL XJTU CompOrg A-Paper (/demo/comporg-exam.pdf)!
    const bankItems=[
      {
        id:uid(),
        category:'exam',
        sectionId:sec1.id,
        kind:'单选',
        tag:'A 卷 · 一、第 1 题',
        docId:d3Id,
        docName:d3.name,
        ref:{doc:d3Id,i:0},
        officialAnswer:true,
        prompt:'在存储程序计算机中，指令和数据均以二进制形式存放在存储器中，CPU 区别它们的依据是（　　）。',
        options:['A. 指令操作码的译码结果','B. 指令和数据所在的存储器单元','C. 指令和数据的寻址方式','D. 指令周期的不同阶段'],
        answer:'D. 指令周期的不同阶段',
        why:'取指周期从主存读出的二进制代码送入 `IR` 视为指令；执行周期从主存读写的二进制代码送入运算器/寄存器视为数据。',
        alsoSources:[{tag:'2022 期末 · 第 1 题',docName:'历年真题汇编'}]
      },
      {
        id:uid(),
        category:'exam',
        sectionId:sec2.id,
        kind:'单选',
        tag:'A 卷 · 一、第 5 题',
        docId:d3Id,
        docName:d3.name,
        ref:{doc:d3Id,i:1},
        officialAnswer:true,
        prompt:'存储器的速度、容量和位价格是衡量其性能的主要指标。下列哪种方法**并不能**提高存储器的存取速度（　　）。',
        options:['A. 虚拟存储器','B. 多体存储器','C. 高速存储元件','D. Cache'],
        answer:'A. 虚拟存储器',
        why:'虚拟存储器用辅存扩展主存的**逻辑容量**，访问缺页时反而需要极慢的磁盘换页；Cache、多体交叉存储器与高速存储元件均用于提升存取速度。',
        correct:true
      },
      {
        id:uid(),
        category:'exam',
        sectionId:sec1.id,
        kind:'单选',
        tag:'A 卷 · 一、第 6 题',
        docId:d3Id,
        docName:d3.name,
        ref:{doc:d3Id,i:1},
        officialAnswer:true,
        prompt:'设某计算机的 CPU 主频为 $20\\,\\mathrm{MHz}$，每条指令的指令周期平均有 $4$ 个时钟周期，则该机的平均指令执行速度是（　　）。',
        options:['A. 1 MIPS','B. 2 MIPS','C. 4 MIPS','D. 5 MIPS'],
        answer:'D. 5 MIPS',
        why:'由性能公式 $\\mathrm{MIPS} = \\dfrac{f}{\\mathrm{CPI} \\times 10^6} = \\dfrac{20 \\times 10^6}{4 \\times 10^6} = \\mathbf{5\\,\\mathrm{MIPS}}$。'
      },
      {
        id:uid(),
        category:'exam',
        sectionId:sec5.id,
        kind:'简答',
        tag:'A 卷 · 二、第 3 题 (5 分)',
        docId:d3Id,
        docName:d3.name,
        ref:{doc:d3Id,i:2},
        officialAnswer:false,
        prompt:'微指令操作控制字段有哪些常用的微命令编码方式？各有何特点？假设某机有 $80$ 条指令，平均每条指令由 $6$ 条微指令编制的微程序实现，其中有 $1$ 条取指微指令是所有指令公用的。已知微指令长度为 $32$ 位，则控制存储器容量至少需要多大？',
        options:[],
        answer:'常用编码方式：**直接表示法**（速度快、微指令最长）、**编码表示法/字段直接编码**（缩短字长、需译码器）、**混合表示法**（折中）。控存至少需要 **$512 \\times 32\\,\\text{位}$（即 $2\\,\\mathrm{KB}$）**。',
        why:'80 条指令各自独享 $6 - 1 = 5$ 条执行微指令，加 $1$ 条公用取指微指令，共需 $80 \\times 5 + 1 = 401$ 条微指令；地址空间按 $2$ 的幂次向上取整为 $2^9 = 512$ 单元，故最小容量为 $512 \\times 32\\,\\text{位} = 2\\,\\mathrm{KB}$。'
      },
      {
        id:uid(),
        category:'exam',
        sectionId:sec3.id,
        kind:'计算',
        tag:'A 卷 · 六、数据表示与运算 (16 分)',
        docId:d3Id,
        docName:d3.name,
        ref:{doc:d3Id,i:3},
        officialAnswer:true,
        prompt:lines(
          '某 16 位计算机中浮点数占 2 字节，阶码和尾数均用补码表示（阶符 2 位、阶码 4 位、数符 2 位、尾数 8 位），采用 **0 舍 1 入法**舍入。写出执行第 8 行语句 `z = x + y` 时的完整计算过程与结果：',
          '```c',
          'main() {',
          '  float x, y, z;',
          '  x = -21/32;',
          '  y = 1/2;',
          '  x *= pow(2, -16);',
          '  y *= pow(2, -14);',
          '  z = x + y;',
          '}',
          '```'
        ),
        options:[],
        answer:'$z = +\\dfrac{43}{128} \\times 2^{-14} \\approx 0.3359 \\times 2^{-14}$，机器浮点表示为阶码 `11 0010`（$-14$）、尾数 `00.01010110` 规格化左移 1 位后得阶码 `11 0001`（$-15$）、尾数 `00.10101100`。',
        why:lines(
          '{{bitfield: 阶符 (2位); 阶码数值 (4位); 数符 (2位); 尾数数值 (8位)}}',
          '',
          '1. **写规格化补码**：$x = -\\frac{21}{32}\\times 2^{-16}$ 的阶码 $[E_x]_补 = \\texttt{11\\,0000}(-16)$、尾数 $[M_x]_补 = \\texttt{11.01011000}$；$y = +\\frac{1}{2}\\times 2^{-14}$ 的阶码 $[E_y]_补 = \\texttt{11\\,0010}(-14)$、尾数 $[M_y]_补 = \\texttt{00.10000000}$。',
          '2. **对阶（小阶向大阶看齐）**：$\\Delta E = -16 - (-14) = -2$，故 $M_x$ 算术右移 2 位（高位补 1）得 `11.11010110`，移出 `00` 舍入不变。',
          '3. **尾数相加并规格化**：`11.11010110 + 00.10000000 = 00.01010110`；正尾数需左规 1 位得 `00.10101100`，阶码减 1 得 `11 0001`（$-15$），无溢出。'
        )
      },
      {
        id:uid(),
        category:'exam',
        sectionId:sec4.id,
        kind:'综合',
        tag:'A 卷 · 七、CPU 设计 (16 分)',
        docId:d3Id,
        docName:d3.name,
        ref:{doc:d3Id,i:4},
        officialAnswer:true,
        stemFigs:[{page:4,box:{x0:0.145,y0:0.395,x1:0.915,y1:0.665}}],
        prompt:'某计算机主要操作部件如图所示（`R0~R3` 通用寄存器、`IR`、`PC`、`A/B` 暂存器、`MM`、`MDR`、`MAR`、`ALU` 与移位器）。\n(1) 指出该 CPU 采用的总线结构，并补充各部件间的主要连接线与数据流向；\n(2) 对指令 `SUB R1, R2`（功能 $R_1 \\leftarrow (R_1) - (R_2)$），用 RTL 写出每个时钟周期的微操作序列及微操作命令；\n(3) 求指令 `SUB R1, R2` 的 CPI。',
        options:[],
        answer:'(1) **单总线结构**（补齐 `总线→IR`、`总线↔PC`、`总线→A/B`、`A/B→ALU`、`总线→MAR`）；(2) 6 拍 RTL（取指 3 拍 + 送 A、送 B、减法写回 R1 共 3 拍）；(3) **$\\mathrm{CPI} = 6$**。',
        why:lines(
          '{{gantt: 指令周期: T1取指[0,1], T2读存[1,2], T3装IR[2,3], T4送A[3,4], T5送B[4,5], T6减写回[5,6]}}',
          '',
          '- **T1**：`MAR ← (PC), PC ← (PC) + 1`（`PCOe, MARWr, +1`）',
          '- **T2**：`MDR ← M(MAR)`（`MemRd, MDRWr`）',
          '- **T3**：`IR ← (MDR)`（`MDROe, IRWr`）',
          '- **T4**：`A ← (R1)`（`R1Oe, AWr`）',
          '- **T5**：`B ← (R2)`（`R2Oe, BWr`）',
          '- **T6**：`R1 ← (A) - (B)`（`ALUOp(-), SLT(V), R1Wr`），共 6 个时钟周期故 $\\mathrm{CPI} = \\mathbf{6}$。'
        ),
        revealed:true,
        correct:true
      }
    ]

    // 2 Interactive AI Quiz sets (§2.1 practice + course mock exam)
    const sec2PracticeId=uid()
    const quizzes=[
      {
        id:uid(),
        title:'§2.1 存储层次与 Cache 映射强化自测',
        sec:sec2.id,
        node:sec2PracticeId,
        items:[
          {
            id:uid(),kind:'单选',
            prompt:'某机主存容量 $16\\,\\mathrm{MB}$，按字节编址；Cache 容量 $64\\,\\mathrm{KB}$，每块 $64\\,\\mathrm{B}$，采用 **4 路组相联映射**。则主存地址中「组号 $G$」占多少位？',
            options:['6 位','8 位','10 位','12 位'],
            answer:'8 位',
            why:'Cache 总块数 $= 64\\,\\mathrm{KB} / 64\\,\\mathrm{B} = 1024 = 2^{10}$ 块；4 路组相联共分 $1024 / 4 = 256 = 2^8$ 组，故组号 $G$ 占 **8 位**（块内偏移 $W=6$ 位，标记 $E=24-8-6=10$ 位）。',
            ref:{doc:d1Id,i:4},refs:[{doc:d1Id,i:4},{doc:d2Id,i:0}],
            submitted:true,response:'8 位',correct:true
          },
          {
            id:uid(),kind:'判断',
            prompt:'采用直接相联映射时，主存地址中的区内块号 $B$ 在每个主存区内都从 0 开始编号，查询区表时只需按地址直接访问，不需要相联比较器。',
            options:['正确','错误'],
            answer:'正确',
            why:'直接映射下每个主存块只能映射到唯一固定的 Cache 块 $b = B$，先按 $B$ 查区表，只需 1 个普通比较器核对区号 $E$ 即可。',
            ref:{doc:d1Id,i:3},refs:[{doc:d1Id,i:3}]
          },
          {
            id:uid(),kind:'单选',
            prompt:'将十进制数 $(100.25)_{10}$ 表示为 32 位 IEEE 754 标准单精度浮点数，其十六进制编码是？',
            options:['42C8 0000H','42C8 8000H','42C9 0000H','C2C8 8000H'],
            answer:'42C8 8000H',
            why:'$(100.25)_{10} = 1.10010001_2 \\times 2^6$，$S=0$，$E=127+6=133=\\texttt{10000101}_2$，$M=\\texttt{10010001000...}$，拼接为 `0100 0010 1100 1000 1000 0000 0000 0000` = **`42C8 8000H`**。',
            ref:{doc:d1Id,i:6},refs:[{doc:d1Id,i:6}]
          }
        ]
      },
      {
        id:uid(),
        title:'期末跨章综合模拟卷（3 题）',
        sec:'__course__',
        node:null,
        items:[
          {
            id:uid(),kind:'单选',
            prompt:'32 位 IEEE 754 浮点数中，当阶码 $E$ 全为 `0` 且尾数 $M$ 不全为 `0` 时，表示的是？',
            options:['±0','±∞','非规格化数','NaN（非数）'],
            answer:'非规格化数',
            why:'IEEE 754 规定 $E=0, M\\neq 0$ 时隐藏位为 `0`，用于平滑表示极小的非规格化数；$E=255, M\\neq 0$ 才表示 NaN。',
            ref:{doc:d1Id,i:5},refs:[{doc:d1Id,i:5}]
          },
          {
            id:uid(),kind:'单选',
            prompt:'与多周期 CPU 相比，流水线 CPU 最核心的性能收益在于？',
            options:['大幅缩短单条指令的执行延迟','缩短整段程序的总体运行时间','完全消除数据通路硬件部件','不需要段间寄存器缓存'],
            answer:'缩短整段程序的总体运行时间',
            why:'流水线通过多条指令重叠执行提升吞吐率，单条指令周期长度并不缩短，但程序总运行时间显著降低。',
            ref:{doc:d1Id,i:8},refs:[{doc:d1Id,i:8}]
          },
          {
            id:uid(),kind:'单选',
            prompt:'在微程序控制单元中，用来存放当前正在执行微指令的部件是？',
            options:['CM（控制存储器）','CMAR（控存地址寄存器）','μIR（微指令寄存器）','IR（指令寄存器）'],
            answer:'μIR（微指令寄存器）',
            why:'CM 存放整套微程序，CMAR 存放待读微指令地址，μIR 锁存当前从 CM 读出的微指令（含 μOP 与 μAddr）。',
            ref:{doc:d1Id,i:9},refs:[{doc:d1Id,i:9}]
          }
        ]
      }
    ]

    const practiceNode=Object.assign(F.root('练习：2.1 存储层次与 Cache 地址映射','学习主题',[]),{
      id:sec2PracticeId,
      parent:ch2.id,
      practice:sec2.id,
      quiz:quizzes[0].id
    })
    all.push(practiceNode)

    function refAt(docObj,pageIdx,needle){
      const txt=docObj.pages[pageIdx]?.text||''
      const at=needle?txt.indexOf(needle):-1
      return at>=0?{doc:docObj.id,i:pageIdx,at,length:needle.length}:{doc:docObj.id,i:pageIdx}
    }

    const notes=[
      {id:uid(),kind:'易错',title:'组相联块表为何「按地址 + 按内容」双模式查询',sec:sec2.id,pinned:true,mastered:false,created:now-3600000*4,
        comment:'先按组号 G 译码直达对应组表，再在组内用少量比较器对 (E,B) 并行相联比较。',
        text:'块表（按地址和按内容访问）用来保存主存块与 Cache 块的映射关系。',
        ref:refAt(d1,4,'块表（按地址和按内容访问）')},
      {id:uid(),kind:'公式',title:'32 位 IEEE 754 真值公式与特殊值表',sec:sec3.id,pinned:true,mastered:false,created:now-3600000*8,
        comment:'偏置常数 +127，规格化数 E∈[1,254] 隐含前导 1，注意 E=0 且 M≠0 为非规格化数。',
        text:'$X = (-1)^S \\times (1.M) \\times 2^{E-127}$（$E: 1\\sim 254$）。',
        ref:refAt(d1,5,'规格化真值公式')},
      {id:uid(),kind:'套路',title:'单总线 CPU 书写 RTL 微操作的 6 拍节奏',sec:sec4.id,pinned:true,mastered:false,created:now-3600000*12,
        comment:'单总线同拍只能走一个数，双目 ALU 运算必须用 T4 送 A、T5 送 B、T6 运算写回。',
        text:'取指 3 拍（MAR←PC → MDR←M → IR←MDR）+ 执行 3 拍（A←R1 → B←R2 → R1←A-B），CPI=6。',
        ref:refAt(d3,4,'SUB R1, R2')},
      {id:uid(),kind:'易错',title:'虚拟存储器提高容量而非存取速度',sec:sec2.id,pinned:false,mastered:false,created:now-3600000*18,
        comment:'选择题高频干扰项：Cache/多体交叉提速，虚拟存储器扩容。',
        text:'高速缓冲存储器 Cache 平滑主存与 CPU 速度差异；虚拟存储器提高存储器容量。',
        ref:refAt(d1,2,'虚拟存储器')},
      {id:uid(),kind:'概念',title:'CPU 区分指令与数据的唯一依据',sec:sec1.id,pinned:false,mastered:true,created:now-3600000*24,
        comment:'存储程序计算机中指令与数据同存一处，仅凭指令周期阶段区分。',
        text:'CPU 依据指令周期的不同阶段区分取回的是指令还是数据。',
        ref:refAt(d1,1,'指令周期的不同阶段')}
    ]

    r.demoStartNodeId=ch2.id
    r.study={
      docs:[d1,d2,d3],
      sections,
      notes,
      quizzes,
      questionBank:{
        items:bankItems,
        extractedDocIds:['exam:'+d3Id],
        extractedPaperIds:[]
      },
      courseOverview:rootOverview,
      outlineReady:true,
      discipline:'stem',
      spineSummary:'以 10 页《COMP461805-计算机组成原理课件.pdf》为主干，配套易错精讲讲义与期末试题 A 卷。',
      doc:d1Id,
      i:3,
      goal:'score',
      settings:{
        scope:sec2.id,
        type:'混合',
        level:'标准',
        count:5,
        useExamples:true,
        refDocs:[d3Id],
        prompt:'重点围绕 Cache 直接/组相联映射、IEEE 754 与补码浮点运算、单总线 CPU 数据通路 RTL 与微程序控存容量出题精讲',
        focus:'第 2 章 Cache 映射、第 3 章浮点运算、第 4 章单总线 CPU 设计与第 5 章微程序控制'
      }
    }

    return all
  }

  return {DEMO_VERSION,build}
})
