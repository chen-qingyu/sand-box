QT += core gui widgets sql charts

CONFIG += c++17

PYTHON_PATH = D:/Python

SOURCES += \
    data.cpp \
    dataquery.cpp \
    main.cpp \
    mainwindow.cpp \
    missionselection.cpp \
    missionsimulation.cpp \
    parameterquery.cpp \
    predictiveevaluation.cpp \
    riskanalysis.cpp \
    satellitetrack.cpp \
    stationinformation.cpp \
    tool.cpp \
    voltageprediction.cpp

HEADERS += \
    data.h \
    dataquery.h \
    mainwindow.h \
    missionselection.h \
    missionsimulation.h \
    parameterquery.h \
    predictiveevaluation.h \
    riskanalysis.h \
    satellitetrack.h \
    stationinformation.h \
    tool.h \
    voltageprediction.h

FORMS += \
    dataquery.ui \
    mainwindow.ui \
    missionselection.ui \
    missionsimulation.ui \
    parameterquery.ui \
    predictiveevaluation.ui \
    riskanalysis.ui \
    satellitetrack.ui \
    stationinformation.ui \
    voltageprediction.ui

DESTDIR = $$PWD/bin

INCLUDEPATH += $$PYTHON_PATH/include
LIBS += $$PYTHON_PATH/libs/python312.lib # for release mode
LIBS += $$PYTHON_PATH/libs/python312_d.lib # for debug mode

DISTFILES += \
    Readme.md \
    res/style.css
